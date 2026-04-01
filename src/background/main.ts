import { getLicenseState, getSettings, saveLicenseState, saveSettings, toPublicLicenseInfo } from '../shared/storage';
import type {
  AnswerLanguage,
  BackgroundResponse,
  GenerateSubjectiveAnswerPayload,
  LicenseState,
  PanelToBackgroundMessage,
  SubjectiveChatMessage,
  SubjectiveSuggestion
} from '../types';

const DOUBAO_ENDPOINT =
  'https://ark.cn-beijing.volces.com/api/v3/chat/completions';
const LICENSE_ACTIVATE_ENDPOINT =
  import.meta.env.VITE_LICENSE_ACTIVATE_ENDPOINT || 'http://127.0.0.1:8787/api/licenses/activate';

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
    // Ignore unsupported browsers during development.
  });

  void ensureLicenseState();
});

chrome.runtime.onMessage.addListener(
  (
    message: PanelToBackgroundMessage,
    _sender,
    sendResponse: (response: BackgroundResponse) => void
  ) => {
    void handleMessage(message).then(sendResponse);
    return true;
  }
);

async function handleMessage(message: PanelToBackgroundMessage): Promise<BackgroundResponse> {
  try {
    switch (message.type) {
      case 'get_settings': {
        const settings = await getSettings();
        return { ok: true, type: 'get_settings', data: settings };
      }
      case 'get_license_status': {
        const licenseState = await getValidatedLicenseState();
        return { ok: true, type: 'get_license_status', data: toPublicLicenseInfo(licenseState) };
      }
      case 'activate_license': {
        const licenseState = await activateLicense(message.payload.licenseKey);
        return { ok: true, type: 'activate_license', data: toPublicLicenseInfo(licenseState) };
      }
      case 'deactivate_license': {
        const licenseState = await deactivateLicense();
        return { ok: true, type: 'deactivate_license', data: toPublicLicenseInfo(licenseState) };
      }
      case 'save_settings': {
        const settings = await saveSettings(message.payload);
        return { ok: true, type: 'save_settings', data: settings };
      }
      case 'generate_subjective_answer': {
        const suggestion = await generateSubjectiveAnswer(message.payload);
        return { ok: true, type: 'generate_subjective_answer', data: suggestion };
      }
      default:
        return assertNever(message);
    }
  } catch (error) {
    return {
      ok: false,
      type: message.type,
      error: error instanceof Error ? error.message : '未知错误'
    };
  }
}

async function generateSubjectiveAnswer(
  payload: GenerateSubjectiveAnswerPayload
): Promise<SubjectiveSuggestion> {
  await assertLicenseActive();
  const settings = await getSettings();
  const answerLanguage = payload.answerLanguage ?? settings.answerLanguage;

  if (!settings.doubaoApiKey) {
    throw new Error('请先在设置中填写豆包 API Key');
  }

  const history = payload.history ?? [];
  const instruction = payload.instruction?.trim();
  const promptInput = buildPrompt(payload, answerLanguage);
  const messages = buildMessages(payload, history, promptInput, answerLanguage);

  const response = await fetch(DOUBAO_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.doubaoApiKey}`
    },
    body: JSON.stringify({
      model: settings.doubaoModel,
      messages,
      temperature: 0.8
    })
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`豆包请求失败：${response.status} ${text}`);
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  const content = json.choices?.[0]?.message?.content?.trim();

  if (!content) {
    throw new Error('豆包未返回有效内容');
  }

  return {
    questionId: payload.question.id,
    promptInput,
    suggestedAnswer: content,
    pendingInstruction: '',
    history: [
      ...history,
      ...(instruction
        ? [
            {
              role: 'user' as const,
              content: instruction
            }
          ]
        : []),
      {
        role: 'assistant',
        content
      }
    ],
    generationStatus: 'success'
  };
}

async function activateLicense(rawLicenseKey: string): Promise<LicenseState> {
  const licenseKey = rawLicenseKey.trim();
  if (!licenseKey) {
    throw new Error('请输入卡密后再激活');
  }

  const machineId = await getOrCreateMachineId();
  const response = await fetch(LICENSE_ACTIVATE_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      licenseKey,
      machineId,
      extensionId: chrome.runtime.id,
      extensionVersion: chrome.runtime.getManifest().version
    })
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`卡密校验失败：${response.status} ${text || '请检查后端服务'}`);
  }

  const result = normalizeLicenseActivationResponse(await response.json());

  if (!result.isValid) {
    throw new Error(result.message || '卡密无效或已失效');
  }

  const nextState = buildLicenseState({
    currentState: await getLicenseState(),
    licenseKey,
    machineId,
    expiresAt: result.expiresAt
  });

  return saveLicenseState(nextState);
}

async function deactivateLicense(): Promise<LicenseState> {
  const currentState = await getLicenseState();
  const nextState: LicenseState = {
    ...currentState,
    status: 'inactive',
    licenseKey: '',
    licenseKeyMasked: '',
    activatedAt: undefined,
    expiresAt: undefined,
    lastValidatedAt: undefined
  };

  return saveLicenseState(nextState);
}

async function assertLicenseActive(): Promise<void> {
  const licenseState = await getValidatedLicenseState();
  if (licenseState.status !== 'active') {
    throw new Error(
      licenseState.status === 'expired' ? '卡密已过期，请更换新的卡密' : '请先激活卡密后再使用'
    );
  }
}

async function getValidatedLicenseState(): Promise<LicenseState> {
  const state = await ensureLicenseState();
  const nextStatus = getLicenseStatusByExpiry(state.expiresAt);

  if (nextStatus === state.status) {
    return state;
  }

  const nextState: LicenseState = {
    ...state,
    status: nextStatus
  };

  await saveLicenseState(nextState);
  return nextState;
}

async function ensureLicenseState(): Promise<LicenseState> {
  const currentState = await getLicenseState();
  if (currentState.machineId) {
    return currentState;
  }

  const machineId =
    typeof crypto?.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const nextState: LicenseState = {
    ...currentState,
    machineId
  };

  await saveLicenseState(nextState);
  return nextState;
}

async function getOrCreateMachineId(): Promise<string> {
  const state = await ensureLicenseState();
  return state.machineId;
}

function buildLicenseState({
  currentState,
  licenseKey,
  machineId,
  expiresAt
}: {
  currentState: LicenseState;
  licenseKey: string;
  machineId: string;
  expiresAt?: string;
}): LicenseState {
  const now = new Date().toISOString();
  return {
    ...currentState,
    status: getLicenseStatusByExpiry(expiresAt),
    licenseKey,
    licenseKeyMasked: maskLicenseKey(licenseKey),
    machineId,
    activatedAt: now,
    expiresAt,
    lastValidatedAt: now
  };
}

function getLicenseStatusByExpiry(expiresAt?: string): LicenseState['status'] {
  if (!expiresAt) {
    return 'active';
  }

  const expiresAtMs = new Date(expiresAt).getTime();
  if (Number.isNaN(expiresAtMs)) {
    return 'active';
  }

  return expiresAtMs > Date.now() ? 'active' : 'expired';
}

function maskLicenseKey(licenseKey: string): string {
  if (licenseKey.length <= 8) {
    return `${licenseKey.slice(0, 2)}****${licenseKey.slice(-2)}`;
  }

  return `${licenseKey.slice(0, 4)}-${'*'.repeat(Math.max(4, licenseKey.length - 8))}-${licenseKey.slice(-4)}`;
}

function normalizeLicenseActivationResponse(payload: unknown): {
  isValid: boolean;
  expiresAt?: string;
  message?: string;
} {
  const result = (payload ?? {}) as {
    code?: number;
    success?: boolean;
    valid?: boolean;
    activated?: boolean;
    expiresAt?: string;
    message?: string;
    msg?: string;
    error?: string;
    data?: {
      valid?: boolean;
      activated?: boolean;
      expiresAt?: string;
      message?: string;
      msg?: string;
      error?: string;
    };
  };

  const data = result.data ?? {};
  const successFlag = result.success === true || result.code === 0;
  const validFlag =
    result.valid === true ||
    result.activated === true ||
    data.valid === true ||
    data.activated === true;
  const isValid = successFlag || validFlag;
  const message = [
    data.message,
    data.msg,
    data.error,
    result.message,
    result.msg,
    result.error
  ]
    .find((item) => typeof item === 'string' && item.trim())
    ?.trim();
  const expiresAt =
    typeof data.expiresAt === 'string'
      ? data.expiresAt
      : typeof result.expiresAt === 'string'
        ? result.expiresAt
        : undefined;

  return {
    isValid,
    expiresAt,
    message
  };
}

function buildPrompt(payload: GenerateSubjectiveAnswerPayload, answerLanguage: AnswerLanguage): string {
  const instruction = payload.instruction?.trim();
  const currentAnswer = payload.currentAnswer?.trim();
  const languageLabel = getLanguageLabel(answerLanguage);

  if (!instruction) {
    return `请根据下面的问题给出自然、简洁、贴题的${languageLabel}回答，长度控制在1到3句，不要使用项目符号。\n\n问题：${payload.question.title}`;
  }

  if (currentAnswer) {
    return `题目：${payload.question.title}\n\n当前回答：${currentAnswer}\n\n用户希望你这样调整：${instruction}\n\n请直接给出优化后的最终回答，最终输出必须使用${languageLabel}，保持自然、像真人填写问卷，不要解释修改过程，也不要使用项目符号。`;
  }

  return `题目：${payload.question.title}\n\n补充要求：${instruction}\n\n请直接给出最终回答，最终输出必须使用${languageLabel}，保持自然、简洁、符合日常表达，不要使用项目符号。`;
}

function buildMessages(
  payload: GenerateSubjectiveAnswerPayload,
  history: SubjectiveChatMessage[],
  promptInput: string,
  answerLanguage: AnswerLanguage
): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const languageLabel = getLanguageLabel(answerLanguage);
  return [
    {
      role: 'system',
      content:
        `你是一个帮助用户填写问卷主观题的助手。你的输出必须像真人在填写问卷：自然、简洁、贴题、可直接粘贴。最终回答必须使用${languageLabel}。若用户用中文提出修改要求，也要理解要求，但最终仍输出${languageLabel}内容。若用户要求修改语气、长度、角度或细节，请结合已有回答继续优化，并只输出最终回答内容。`
    },
    {
      role: 'user',
      content: `题目背景：${payload.question.title}`
    },
    ...history.map((item) => ({
      role: item.role,
      content: item.content
    })),
    {
      role: 'user',
      content: promptInput
    }
  ];
}

function getLanguageLabel(language: AnswerLanguage): string {
  switch (language) {
    case 'zh-CN':
      return '简体中文';
    case 'en':
      return '英语';
    case 'fr':
      return '法语';
    case 'de':
      return '德语';
    case 'es':
      return '西班牙语';
    case 'ja':
      return '日语';
    case 'ko':
      return '韩语';
    case 'ru':
      return '俄语';
    case 'it':
      return '意大利语';
  }
}

function assertNever(message: never): BackgroundResponse {
  throw new Error(`Unhandled message: ${JSON.stringify(message)}`);
}
