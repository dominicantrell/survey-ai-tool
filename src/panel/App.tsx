import { type ReactNode, useEffect, useRef, useState } from 'react';
import { sendToActiveTab, sendToBackground } from '../shared/message';
import {
  DEFAULT_RULE_CONFIG,
  DEFAULT_SETTINGS,
  type AnswerLanguage,
  type AppSettings,
  type ChoiceExecutionResult,
  type ChoiceRuleConfig,
  type ExecutionStatus,
  type GenerationStatus,
  type LicenseStatus,
  type PageLanguageDetection,
  type PublicLicenseInfo,
  type Question,
  type ScanNotice,
  type SubjectiveChatMessage,
  type SubjectiveSuggestion
} from '../types';

const TIMING_LABELS = {
  slow: '慢',
  standard: '标准',
  fast: '快'
} as const;

const POSITION_LABELS = {
  front: '偏前',
  middle: '偏中',
  back: '偏后',
  uniform: '均匀'
} as const;

const SEMANTIC_LABELS = {
  positive: '正向',
  neutral: '中立',
  conservative: '保守'
} as const;

const SUBJECTIVE_QUICK_ACTIONS = [
  '更口语一点',
  '更真诚一点',
  '缩短到一句话',
  '补充一些细节',
  '改得更正式'
] as const;

const LANGUAGE_LABELS: Record<AnswerLanguage, string> = {
  'zh-CN': '简体中文',
  en: '英语',
  fr: '法语',
  de: '德语',
  es: '西班牙语',
  ja: '日语',
  ko: '韩语',
  ru: '俄语',
  it: '意大利语'
};

const MANUAL_SUBJECTIVE_ID = 'manual-subjective';

export function App() {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [scanStatus, setScanStatus] = useState<'idle' | 'loading' | 'success' | 'failed'>('idle');
  const [scanError, setScanError] = useState('');
  const [executionStatus, setExecutionStatus] = useState<ExecutionStatus>('idle');
  const [executionError, setExecutionError] = useState('');
  const [results, setResults] = useState<ChoiceExecutionResult[]>([]);
  const [ruleConfig, setRuleConfig] = useState<ChoiceRuleConfig>(DEFAULT_RULE_CONFIG);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [settingsMessage, setSettingsMessage] = useState('');
  const [licenseInfo, setLicenseInfo] = useState<PublicLicenseInfo | null>(null);
  const [licenseKeyInput, setLicenseKeyInput] = useState('');
  const [activationMessage, setActivationMessage] = useState('');
  const [isActivating, setIsActivating] = useState(false);
  const [suggestions, setSuggestions] = useState<Record<string, SubjectiveSuggestion>>({});
  const [activeSubjectiveId, setActiveSubjectiveId] = useState('');
  const [detectedLanguage, setDetectedLanguage] = useState<PageLanguageDetection | null>(null);
  const [scanNotice, setScanNotice] = useState<ScanNotice | null>(null);
  const [manualQuestionInput, setManualQuestionInput] = useState('');
  const [quickNavOpen, setQuickNavOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactCopyMessage, setContactCopyMessage] = useState('');
  const [activeSection, setActiveSection] = useState('license');
  const licenseSectionRef = useRef<HTMLElement | null>(null);
  const overviewSectionRef = useRef<HTMLElement | null>(null);
  const choiceSectionRef = useRef<HTMLElement | null>(null);
  const subjectiveSectionRef = useRef<HTMLElement | null>(null);
  const settingsSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    void loadInitialData();
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      const sectionEntries = [
        { id: 'license', ref: licenseSectionRef },
        { id: 'overview', ref: overviewSectionRef },
        { id: 'choice', ref: choiceSectionRef },
        { id: 'subjective', ref: subjectiveSectionRef },
        { id: 'settings', ref: settingsSectionRef }
      ];

      const activeEntry = sectionEntries
        .map((entry) => ({
          id: entry.id,
          top: entry.ref.current?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY
        }))
        .filter((entry) => Number.isFinite(entry.top))
        .sort((left, right) => Math.abs(left.top - 112) - Math.abs(right.top - 112))[0];

      if (activeEntry) {
        setActiveSection(activeEntry.id);
      }
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, []);

  const isLicensed = licenseInfo?.status === 'active';
  const featureLocked = !isLicensed;

  async function loadInitialData() {
    const [settingsResponse, licenseResponse] = await Promise.all([
      sendToBackground({ type: 'get_settings' }),
      sendToBackground({ type: 'get_license_status' })
    ]);

    if (settingsResponse.ok && settingsResponse.type === 'get_settings') {
      setSettings(settingsResponse.data);
    }

    if (licenseResponse.ok && licenseResponse.type === 'get_license_status') {
      setLicenseInfo(licenseResponse.data);
    }
  }

  function ensureActivated(actionLabel: string): boolean {
    if (!isLicensed) {
      setActivationMessage(
        licenseInfo?.status === 'expired'
          ? `卡密已过期，更新卡密后才能继续${actionLabel}`
          : `请先输入并激活卡密，然后再${actionLabel}`
      );
      return false;
    }

    return true;
  }

  async function handleScanPage() {
    if (!ensureActivated('使用插件')) {
      return;
    }

    setScanStatus('loading');
    setScanError('');
    setScanNotice(null);
    const response = await sendToActiveTab({ type: 'scan_page' });

    if (!response.ok) {
      setScanStatus('failed');
      setScanError(response.error);
      setScanNotice(buildFailureNotice(response.error));
      return;
    }

    if (response.type !== 'scan_page') {
      setScanStatus('failed');
      setScanError('识别响应类型不匹配');
      setScanNotice(buildFailureNotice('识别响应类型不匹配'));
      return;
    }

    setQuestions(response.data.questions);
    setScanNotice(response.data.notice ?? null);
    setScanStatus(response.data.notice?.level === 'error' ? 'failed' : 'success');
    setScanError(response.data.notice?.level === 'error' ? response.data.notice.detail : '');
    setResults([]);
    setExecutionStatus('idle');
    setDetectedLanguage(response.data.detectedLanguage);
    setSettings((current) => ({
      ...current,
      answerLanguage: response.data.detectedLanguage.language
    }));
  }

  async function handleExecuteChoices() {
    if (!ensureActivated('自动填写选择题')) {
      return;
    }

    setExecutionStatus('running');
    setExecutionError('');

    const response = await sendToActiveTab({
      type: 'execute_choice_rules',
      payload: { ruleConfig }
    });

    if (!response.ok) {
      setExecutionStatus('failed');
      setExecutionError(response.error);
      return;
    }

    if (response.type !== 'execute_choice_rules') {
      setExecutionStatus('failed');
      setExecutionError('执行响应类型不匹配');
      return;
    }

    const data = response.data;
    setResults(data);
    const hasFailure = data.some((item) => item.status === 'failed');
    const hasSuccess = data.some((item) => item.status === 'success');

    if (hasFailure && hasSuccess) {
      setExecutionStatus('partial');
    } else if (hasFailure) {
      setExecutionStatus('failed');
    } else {
      setExecutionStatus('success');
    }
  }

  async function handleSaveSettings() {
    const response = await sendToBackground({
      type: 'save_settings',
      payload: settings
    });

    if (!response.ok) {
      setSettingsMessage(response.error);
      return;
    }

    if (response.type !== 'save_settings') {
      setSettingsMessage('保存响应类型不匹配');
      return;
    }

    setSettingsMessage('豆包配置已保存');
  }

  async function handleGenerateSubjective(question: Question) {
    if (!ensureActivated('生成主观题回答')) {
      return;
    }

    if (!question.title.trim()) {
      setSuggestions((current) => ({
        ...current,
        [question.id]: {
          questionId: question.id,
          promptInput: '',
          suggestedAnswer: current[question.id]?.suggestedAnswer ?? '',
          pendingInstruction: current[question.id]?.pendingInstruction ?? '',
          history: current[question.id]?.history ?? [],
          generationStatus: 'failed',
          errorMessage: '请先粘贴题目内容，再让 AI 生成回答'
        }
      }));
      return;
    }

    const currentSuggestion = suggestions[question.id];
    setActiveSubjectiveId(question.id);
    setSuggestions((current) => ({
      ...current,
      [question.id]: {
        questionId: question.id,
        promptInput: question.title,
        suggestedAnswer: currentSuggestion?.suggestedAnswer ?? '',
        pendingInstruction: currentSuggestion?.pendingInstruction ?? '',
        history: currentSuggestion?.history ?? [],
        generationStatus: 'loading'
      }
    }));

    const response = await sendToBackground({
      type: 'generate_subjective_answer',
      payload: {
        question,
        instruction: currentSuggestion?.pendingInstruction?.trim(),
        currentAnswer: currentSuggestion?.suggestedAnswer,
        history: currentSuggestion?.history ?? [],
        answerLanguage: settings.answerLanguage
      }
    });

    if (!response.ok) {
      setSuggestions((current) => ({
        ...current,
        [question.id]: {
          questionId: question.id,
          promptInput: question.title,
          suggestedAnswer: current[question.id]?.suggestedAnswer ?? '',
          pendingInstruction: current[question.id]?.pendingInstruction ?? '',
          history: current[question.id]?.history ?? [],
          generationStatus: 'failed',
          errorMessage: response.error
        }
      }));
      return;
    }

    if (response.type !== 'generate_subjective_answer') {
      setSuggestions((current) => ({
        ...current,
        [question.id]: {
          questionId: question.id,
          promptInput: question.title,
          suggestedAnswer: current[question.id]?.suggestedAnswer ?? '',
          pendingInstruction: current[question.id]?.pendingInstruction ?? '',
          history: current[question.id]?.history ?? [],
          generationStatus: 'failed',
          errorMessage: '主观题响应类型不匹配'
        }
      }));
      return;
    }

    setSuggestions((current) => ({
      ...current,
      [question.id]: response.data
    }));
  }

  async function handleApplySubjective(questionId: string) {
    if (!ensureActivated('回填主观题回答')) {
      return;
    }

    const suggestion = suggestions[questionId];
    if (!suggestion?.suggestedAnswer) {
      return;
    }

    const response = await sendToActiveTab({
      type: 'apply_subjective_answer',
      payload: {
        questionId,
        answer: suggestion.suggestedAnswer
      }
    });

    if (!response.ok) {
      setSuggestions((current) => ({
        ...current,
        [questionId]: {
          ...current[questionId],
          generationStatus: 'failed',
          errorMessage: response.error
        }
      }));
    }
  }

  async function handleActivateLicense() {
    const licenseKey = licenseKeyInput.trim();
    if (!licenseKey) {
      setActivationMessage('请输入卡密后再激活');
      return;
    }

    setIsActivating(true);
    setActivationMessage('');
    const response = await sendToBackground({
      type: 'activate_license',
      payload: { licenseKey }
    });
    setIsActivating(false);

    if (!response.ok) {
      setActivationMessage(response.error);
      return;
    }

    if (response.type !== 'activate_license') {
      setActivationMessage('卡密激活响应类型不匹配');
      return;
    }

    setLicenseInfo(response.data);
    setLicenseKeyInput('');
    setActivationMessage(
      response.data.expiresAt
        ? `卡密已激活，可用至 ${formatDateTime(response.data.expiresAt)}`
        : '卡密已激活，现在可以使用全部功能'
    );
  }

  async function handleDeactivateLicense() {
    const response = await sendToBackground({ type: 'deactivate_license' });
    if (!response.ok) {
      setActivationMessage(response.error);
      return;
    }

    if (response.type !== 'deactivate_license') {
      setActivationMessage('卡密解绑响应类型不匹配');
      return;
    }

    setLicenseInfo(response.data);
    setActivationMessage('本地激活状态已清除');
  }

  function updateSuggestion(questionId: string, value: string) {
    setSuggestions((current) => ({
      ...current,
      [questionId]: {
        questionId,
        promptInput: current[questionId]?.promptInput ?? '',
        suggestedAnswer: value,
        pendingInstruction: current[questionId]?.pendingInstruction ?? '',
        history: current[questionId]?.history ?? [],
        generationStatus: (current[questionId]?.generationStatus ?? 'success') as GenerationStatus,
        errorMessage: current[questionId]?.errorMessage
      }
    }));
  }

  function updateSubjectiveInstruction(questionId: string, value: string) {
    setSuggestions((current) => ({
      ...current,
      [questionId]: {
        questionId,
        promptInput: current[questionId]?.promptInput ?? '',
        suggestedAnswer: current[questionId]?.suggestedAnswer ?? '',
        pendingInstruction: value,
        history: current[questionId]?.history ?? [],
        generationStatus: (current[questionId]?.generationStatus ?? 'idle') as GenerationStatus,
        errorMessage: current[questionId]?.errorMessage
      }
    }));
  }

  function appendQuickInstruction(questionId: string, value: string) {
    setSuggestions((current) => {
      const existing = current[questionId];
      const nextInstruction = [existing?.pendingInstruction?.trim(), value].filter(Boolean).join('；');
      return {
        ...current,
        [questionId]: {
          questionId,
          promptInput: existing?.promptInput ?? '',
          suggestedAnswer: existing?.suggestedAnswer ?? '',
          pendingInstruction: nextInstruction,
          history: existing?.history ?? [],
          generationStatus: (existing?.generationStatus ?? 'idle') as GenerationStatus,
          errorMessage: existing?.errorMessage
        }
      };
    });
  }

  function clearSubjectiveHistory(questionId: string, questionTitle: string) {
    setSuggestions((current) => ({
      ...current,
      [questionId]: {
        questionId,
        promptInput: questionTitle,
        suggestedAnswer: current[questionId]?.suggestedAnswer ?? '',
        pendingInstruction: '',
        history: [],
        generationStatus: 'idle'
      }
    }));
  }

  const manualSubjectiveQuestion: Question = {
    id: MANUAL_SUBJECTIVE_ID,
    index: -1,
    type: 'subjective_text',
    title: manualQuestionInput.trim(),
    options: [],
    required: false,
    locator: {
      selector: ''
    },
    supportStatus: 'supported'
  };

  function renderSubjectiveAssistant(question: Question, manualMode: boolean) {
    const suggestion = suggestions[question.id];
    return (
      <div className={manualMode ? 'subjective-assistant-shell subjective-assistant-shell-manual' : 'subjective-card'} key={question.id}>
        {!manualMode ? (
          <div className="result-head">
            <strong>{question.title}</strong>
            <span className={`badge badge-${suggestion?.generationStatus ?? 'idle'}`}>
              {formatGenerationStatus(suggestion?.generationStatus ?? 'idle')}
            </span>
          </div>
        ) : (
          <div className="result-head">
            <strong>AI 对话区</strong>
            <span className={`badge badge-${suggestion?.generationStatus ?? 'idle'}`}>
              {formatGenerationStatus(suggestion?.generationStatus ?? 'idle')}
            </span>
          </div>
        )}
        <div className="subjective-chat">
          {(suggestion?.history ?? []).length === 0 ? (
            <p className="muted">
              {manualMode ? '先粘贴题目，再生成初稿；之后你可以继续输入要求，让 AI 按上下文改写。' : '先生成初稿，之后可以继续输入要求，让 AI 按上下文改写。'}
            </p>
          ) : (
            (suggestion?.history ?? []).map((message: SubjectiveChatMessage, index: number) => (
              <ChatBubble key={`${question.id}-${index}`} message={message} />
            ))
          )}
        </div>
        <textarea
          rows={5}
          placeholder="生成后可在这里编辑回答"
          value={suggestion?.suggestedAnswer ?? ''}
          onChange={(event) => updateSuggestion(question.id, event.target.value)}
        />
        <textarea
          rows={3}
          placeholder="例如：更口语一点，控制在两句话内，突出服务态度"
          value={suggestion?.pendingInstruction ?? ''}
          onChange={(event) => updateSubjectiveInstruction(question.id, event.target.value)}
        />
        <div className="quick-actions">
          {SUBJECTIVE_QUICK_ACTIONS.map((action) => (
            <button
              key={action}
              className="chip-button"
              type="button"
              onClick={() => appendQuickInstruction(question.id, action)}
            >
              {action}
            </button>
          ))}
        </div>
        {suggestion?.errorMessage ? <p className="error-text">{suggestion.errorMessage}</p> : null}
        {manualMode ? <p className="muted">手动粘贴题目生成的内容仅用于 AI 问答，暂不支持自动回填到页面。</p> : null}
        <div className="subjective-actions">
          <button
            className="secondary-button"
            onClick={() => handleGenerateSubjective(question)}
            disabled={
              featureLocked ||
              (activeSubjectiveId === question.id && suggestion?.generationStatus === 'loading')
            }
          >
            {activeSubjectiveId === question.id && suggestion?.generationStatus === 'loading'
              ? '生成中...'
              : suggestion?.history?.length
                ? '继续优化'
                : '生成初稿'}
          </button>
          <button
            className="secondary-button"
            onClick={() => handleApplySubjective(question.id)}
            disabled={manualMode || featureLocked || !suggestion?.suggestedAnswer}
          >
            回填到页面
          </button>
          <button
            className="ghost-button"
            onClick={() => clearSubjectiveHistory(question.id, question.title)}
            disabled={!suggestion?.history?.length && !suggestion?.pendingInstruction}
          >
            清空对话
          </button>
        </div>
      </div>
    );
  }

  const supportedChoices = questions.filter((question) =>
    ['single_choice', 'multiple_choice', 'scale_choice'].includes(question.type)
  );
  const subjectiveQuestions = questions.filter((question) => question.type === 'subjective_text');
  const unsupportedQuestions = questions.filter((question) => question.supportStatus === 'unsupported');
  const quickNavItems = [
    { id: 'license', label: '卡密激活', hint: isLicensed ? '查看激活状态' : '先激活才能使用', ref: licenseSectionRef },
    { id: 'overview', label: '当前页概览', hint: `已识别 ${questions.length} 题`, ref: overviewSectionRef },
    { id: 'choice', label: '选择题规则', hint: `${supportedChoices.length} 题可自动填写`, ref: choiceSectionRef },
    { id: 'subjective', label: '主观题辅助', hint: `${subjectiveQuestions.length} 题可生成`, ref: subjectiveSectionRef },
    { id: 'settings', label: '豆包设置', hint: '语言与模型配置', ref: settingsSectionRef }
  ];
  const scanSummary = buildScanSummary({
    scanStatus,
    featureLocked,
    questionCount: questions.length,
    supportedChoiceCount: supportedChoices.length,
    subjectiveCount: subjectiveQuestions.length,
    unsupportedCount: unsupportedQuestions.length
  });

  function scrollToSection(sectionId: string) {
    const target = quickNavItems.find((item) => item.id === sectionId)?.ref.current;
    if (!target) {
      return;
    }

    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActiveSection(sectionId);
    setQuickNavOpen(false);
  }

  async function handleCopyContact() {
    const qq = '2824341842';

    try {
      await navigator.clipboard.writeText(qq);
      setContactCopyMessage('QQ 已复制');
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = qq;
      textarea.setAttribute('readonly', 'true');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      textarea.style.pointerEvents = 'none';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();

      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      setContactCopyMessage(copied ? 'QQ 已复制' : '复制失败，请手动添加');
    }

    window.setTimeout(() => {
      setContactCopyMessage('');
    }, 1800);
  }

  return (
    <div className="app-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">问卷 AI 辅助工具</p>
          <h1>规则驱动的问卷填写助手</h1>
          <p className="muted hero-note">
            {isLicensed
              ? `当前已激活，可在设备 ${licenseInfo?.machineId ?? '-'} 上使用`
              : '当前为未激活状态，输入卡密后才可使用自动填写与 AI 辅助功能'}
          </p>
        </div>
        <button className="primary-button" onClick={handleScanPage} disabled={featureLocked || scanStatus === 'loading'}>
          {scanStatus === 'loading' ? '识别中...' : '识别当前页面'}
        </button>
      </header>

      <section className="panel-card" ref={licenseSectionRef}>
        <div className="license-head">
          <div>
            <h2>卡密激活</h2>
            <p className="muted">
              状态：<span className={`badge badge-${licenseInfo?.status ?? 'inactive'}`}>{formatLicenseStatus(licenseInfo?.status ?? 'inactive')}</span>
            </p>
          </div>
          {licenseInfo?.licenseKeyMasked ? <span className="license-code">{licenseInfo.licenseKeyMasked}</span> : null}
        </div>

        {!isLicensed ? (
          <div className="license-form">
            <label>
              输入卡密
              <input
                type="password"
                value={licenseKeyInput}
                onChange={(event) => setLicenseKeyInput(event.target.value)}
                placeholder="请输入你手动发放的卡密"
              />
            </label>
            <button className="secondary-button" onClick={handleActivateLicense} disabled={isActivating}>
              {isActivating ? '激活中...' : '激活卡密'}
            </button>
          </div>
        ) : (
          <div className="license-meta">
            <p>设备标识：{licenseInfo?.machineId ?? '-'}</p>
            <p>激活时间：{formatDateTime(licenseInfo?.activatedAt)}</p>
            <p>到期时间：{licenseInfo?.expiresAt ? formatDateTime(licenseInfo.expiresAt) : '未设置'}</p>
            <button className="ghost-button" onClick={handleDeactivateLicense}>
              清除本地激活状态
            </button>
          </div>
        )}

        {activationMessage ? <p className="license-message">{activationMessage}</p> : null}
      </section>

      <section className="panel-card" ref={overviewSectionRef}>
        <h2>当前页概览</h2>
        {featureLocked ? <p className="locked-hint">激活卡密后才会读取当前页面题目。</p> : null}
        <div className="summary-banner">
          <div>
            <p className="summary-label">下一步建议</p>
            <strong>{scanSummary.title}</strong>
          </div>
          <p className="summary-copy">{scanSummary.detail}</p>
        </div>
        <div className="stats-grid">
          <StatCard label="选择题" value={supportedChoices.length} />
          <StatCard label="主观题" value={subjectiveQuestions.length} />
          <StatCard label="暂不支持" value={unsupportedQuestions.length} />
        </div>
        <StatusLine
          title="识别状态"
          status={scanStatus}
          message={scanError || '识别后会在这里显示当前页题目统计'}
        />
        {scanNotice ? <ScanNoticeCard notice={scanNotice} /> : null}
      </section>

      <section className="panel-card" ref={choiceSectionRef}>
        <h2>选择题规则</h2>
        <div className="form-grid">
          <label>
            位置偏好
            <select
              value={ruleConfig.positionBias}
              onChange={(event) =>
                setRuleConfig((current) => ({
                  ...current,
                  positionBias: event.target.value as ChoiceRuleConfig['positionBias']
                }))
              }
            >
              <option value="front">偏前</option>
              <option value="middle">偏中</option>
              <option value="back">偏后</option>
              <option value="uniform">均匀</option>
            </select>
          </label>

          <label>
            语义偏好
            <select
              value={ruleConfig.semanticPreference}
              onChange={(event) =>
                setRuleConfig((current) => ({
                  ...current,
                  semanticPreference: event.target.value as ChoiceRuleConfig['semanticPreference']
                }))
              }
            >
              <option value="positive">正向</option>
              <option value="neutral">中立</option>
              <option value="conservative">保守</option>
            </select>
          </label>

          <label>
            多选最少数量
            <input
              type="number"
              min={1}
              max={10}
              value={ruleConfig.multiSelectCountRange.min}
              onChange={(event) =>
                setRuleConfig((current) => ({
                  ...current,
                  multiSelectCountRange: {
                    ...current.multiSelectCountRange,
                    min: Number(event.target.value)
                  }
                }))
              }
            />
          </label>

          <label>
            多选最多数量
            <input
              type="number"
              min={1}
              max={10}
              value={ruleConfig.multiSelectCountRange.max}
              onChange={(event) =>
                setRuleConfig((current) => ({
                  ...current,
                  multiSelectCountRange: {
                    ...current.multiSelectCountRange,
                    max: Number(event.target.value)
                  }
                }))
              }
            />
          </label>

          <label>
            节奏速度
            <select
              value={ruleConfig.timingProfile}
              onChange={(event) =>
                setRuleConfig((current) => ({
                  ...current,
                  timingProfile: event.target.value as ChoiceRuleConfig['timingProfile']
                }))
              }
            >
              <option value="slow">慢</option>
              <option value="standard">标准</option>
              <option value="fast">快</option>
            </select>
          </label>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={ruleConfig.extremeAvoidance}
              onChange={(event) =>
                setRuleConfig((current) => ({
                  ...current,
                  extremeAvoidance: event.target.checked
                }))
              }
            />
            开启极端选项规避
          </label>
        </div>

        <div className="rule-summary">
          当前规则：{POSITION_LABELS[ruleConfig.positionBias]} / {SEMANTIC_LABELS[ruleConfig.semanticPreference]} / 多选
          {ruleConfig.multiSelectCountRange.min}-{ruleConfig.multiSelectCountRange.max} 项 / {TIMING_LABELS[ruleConfig.timingProfile]}速 /
          {ruleConfig.extremeAvoidance ? '规避极端' : '允许极端'}
        </div>

        <button
          className="danger-button"
          onClick={handleExecuteChoices}
          disabled={
            featureLocked ||
            scanStatus !== 'success' ||
            supportedChoices.length === 0 ||
            executionStatus === 'running'
          }
        >
          {executionStatus === 'running' ? '正在自动填写...' : '开始自动填写当前页选择题'}
        </button>

        <StatusLine
          title="执行状态"
          status={executionStatus}
          message={executionError || '执行后会在下方显示每道选择题的实际结果'}
        />

        <div className="result-list">
          {results.length === 0 ? (
            <EmptyState
              title="还没有执行记录"
              description={
                supportedChoices.length > 0
                  ? '先完成页面识别，然后点击“开始自动填写当前页选择题”，这里会显示每道题实际点了哪些选项。'
                  : '当前页还没有可自动填写的选择题，所以这里暂时不会出现执行结果。'
              }
            />
          ) : null}
          {results.map((result) => (
            <article className="result-card" key={result.questionId}>
              <div className="result-head">
                <strong>{findQuestionTitle(questions, result.questionId)}</strong>
                <span className={`badge badge-${result.status}`}>{formatResultStatus(result.status)}</span>
              </div>
              <p>实际选择：{result.actualSelections.join(' / ') || '无'}</p>
              <p>规则标签：{formatReasonTags(result.reasonTags)}</p>
              {result.errorMessage ? <p className="error-text">{result.errorMessage}</p> : null}
            </article>
          ))}
        </div>
      </section>

      <section className="panel-card" ref={subjectiveSectionRef}>
        <h2>主观题 AI 辅助</h2>
        {featureLocked ? <p className="locked-hint">激活卡密后才可生成和回填主观题内容。</p> : null}
        <p className="muted">
          当前输出语言：{LANGUAGE_LABELS[settings.answerLanguage]}
          {detectedLanguage
            ? ` · 页面识别：${LANGUAGE_LABELS[detectedLanguage.language]}（${formatConfidence(detectedLanguage.confidence)}，${formatLanguageSource(
                detectedLanguage.source
              )}）`
            : ''}
        </p>
        <div className="subjective-list">
          {subjectiveQuestions.length === 0 ? (
            <EmptyState
              title="当前页暂无可识别主观题"
              description="如果页面里明明有填空题或文本框，可以先刷新问卷页面后重新识别一次；如果还是没识别出来，可以直接在下面手动粘贴题目，让 AI 继续问答。"
            />
          ) : null}
          <article className="subjective-card subjective-card-manual">
            <div className="result-head">
              <strong>手动粘贴题目</strong>
              <span className="badge badge-info">兜底输入</span>
            </div>
            <p className="muted">
              如果扩展没有识别出题目，直接把题干粘贴到这里，下面的 AI 对话会继续保留上下文。
            </p>
            <textarea
              rows={4}
              placeholder="把没有识别出来的主观题题目粘贴到这里"
              value={manualQuestionInput}
              onChange={(event) => setManualQuestionInput(event.target.value)}
            />
            <div className="subjective-manual-assistant">{renderSubjectiveAssistant(manualSubjectiveQuestion, true)}</div>
          </article>
          {subjectiveQuestions.map((question) => {
            return renderSubjectiveAssistant(question, false);
          })}
        </div>
      </section>

      <section className="panel-card" ref={settingsSectionRef}>
        <h2>豆包设置</h2>
        <div className="form-grid">
          <label>
            API Key
            <input
              type="password"
              value={settings.doubaoApiKey}
              onChange={(event) =>
                setSettings((current) => ({
                  ...current,
                  doubaoApiKey: event.target.value
                }))
              }
              placeholder="请输入豆包 API Key"
            />
          </label>
          <label>
            模型名称
            <input
              type="text"
              value={settings.doubaoModel}
              onChange={(event) =>
                setSettings((current) => ({
                  ...current,
                  doubaoModel: event.target.value
                }))
              }
            />
          </label>
          <label>
            主观题输出语言
            <select
              value={settings.answerLanguage}
              onChange={(event) =>
                setSettings((current) => ({
                  ...current,
                  answerLanguage: event.target.value as AnswerLanguage
                }))
              }
            >
              {Object.entries(LANGUAGE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button className="secondary-button" onClick={handleSaveSettings}>
          保存豆包配置
        </button>
        {settingsMessage ? <p className="muted">{settingsMessage}</p> : null}
      </section>

      <div className="floating-actions">
        <div className={`contact-fab ${contactOpen ? 'contact-fab-open' : ''}`}>
          {contactOpen ? (
            <div className="contact-panel" aria-label="联系方式">
              <div className="contact-panel-head">
                <strong>联系支持</strong>
                <button
                  className="quick-nav-close"
                  type="button"
                  onClick={() => setContactOpen(false)}
                  aria-label="收起联系方式"
                >
                  收起
                </button>
              </div>
              <p className="contact-copy">如果识别异常、卡密激活失败，或者想补兼容新题型，可以直接联系我。</p>
              <button
                className="contact-qq-card"
                type="button"
                onClick={handleCopyContact}
                aria-label="复制 QQ 号 2824341842"
              >
                <span className="contact-label">QQ</span>
                <strong>2824341842</strong>
                <span className="contact-copy-hint">{contactCopyMessage || '点击即可复制'}</span>
              </button>
            </div>
          ) : null}
          <button
            className="contact-trigger"
            type="button"
            onClick={() => setContactOpen((current) => !current)}
            aria-expanded={contactOpen}
            aria-label="打开联系方式"
          >
            <FabIconShell>
              <ContactIcon />
            </FabIconShell>
            <span>联系</span>
          </button>
        </div>

        <div className={`quick-nav ${quickNavOpen ? 'quick-nav-open' : ''}`}>
          {quickNavOpen ? (
            <div className="quick-nav-panel" aria-label="快速定位区块">
              <div className="quick-nav-head">
                <strong>快速定位</strong>
                <button
                  className="quick-nav-close"
                  type="button"
                  onClick={() => setQuickNavOpen(false)}
                  aria-label="收起快速定位"
                >
                  收起
                </button>
              </div>
              <div className="quick-nav-list">
                {quickNavItems.map((item) => (
                  <button
                    key={item.id}
                    className={`quick-nav-item ${activeSection === item.id ? 'quick-nav-item-active' : ''}`}
                    type="button"
                    onClick={() => scrollToSection(item.id)}
                  >
                    <strong>{item.label}</strong>
                    <span>{item.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <button
            className="quick-nav-trigger"
            type="button"
            onClick={() => setQuickNavOpen((current) => !current)}
            aria-expanded={quickNavOpen}
            aria-label="打开快速定位"
          >
            <FabIconShell>
              <LocateIcon />
            </FabIconShell>
            <span>定位</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function findQuestionTitle(questions: Question[], questionId: string): string {
  return questions.find((question) => question.id === questionId)?.title ?? questionId;
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="stat-card">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ChatBubble({ message }: { message: SubjectiveChatMessage }) {
  return (
    <div className={`chat-bubble chat-bubble-${message.role}`}>
      <span className="chat-role">{message.role === 'user' ? '你的要求' : 'AI 回答'}</span>
      <p>{message.content}</p>
    </div>
  );
}

function FabIconShell({ children }: { children: ReactNode }) {
  return <span className="fab-icon-shell">{children}</span>;
}

function ContactIcon() {
  return (
    <svg className="fab-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M6.5 7.5A3.5 3.5 0 0 1 10 4h4a3.5 3.5 0 0 1 3.5 3.5v4A3.5 3.5 0 0 1 14 15H11l-3.5 3v-3H10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="9.5" r="0.9" fill="currentColor" />
      <circle cx="13" cy="9.5" r="0.9" fill="currentColor" />
      <circle cx="16" cy="9.5" r="0.9" fill="currentColor" />
    </svg>
  );
}

function LocateIcon() {
  return (
    <svg className="fab-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="6.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="12" r="1.7" fill="currentColor" />
      <path
        d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function EmptyState({
  title,
  description
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <p>{description}</p>
    </div>
  );
}

function StatusLine({
  title,
  status,
  message
}: {
  title: string;
  status: string;
  message: string;
}) {
  const label =
    title === '执行状态' ? formatExecutionStatus(status as ExecutionStatus) : formatScanStatus(status);

  return (
    <div className="status-line">
      <span className={`badge badge-${status}`}>{title}: {label}</span>
      <p>{message}</p>
    </div>
  );
}

function ScanNoticeCard({ notice }: { notice: ScanNotice }) {
  return (
    <article className={`scan-notice scan-notice-${notice.level}`}>
      <div className="scan-notice-head">
        <strong>{notice.title}</strong>
        <span className={`badge badge-${notice.level}`}>{formatNoticeLevel(notice.level)}</span>
      </div>
      <p>{notice.detail}</p>
      <div className="scan-actions">
        {notice.actions.map((action) => (
          <span className="scan-action-chip" key={action}>
            {action}
          </span>
        ))}
      </div>
    </article>
  );
}

function formatConfidence(confidence: PageLanguageDetection['confidence']): string {
  switch (confidence) {
    case 'high':
      return '高置信度';
    case 'medium':
      return '中置信度';
    case 'low':
      return '低置信度';
  }
}

function formatLanguageSource(source: PageLanguageDetection['source']): string {
  switch (source) {
    case 'html_lang':
      return '页面语言标记';
    case 'meta':
      return 'meta 标记';
    case 'content':
      return '页面内容';
  }
}

function formatNoticeLevel(level: ScanNotice['level']): string {
  switch (level) {
    case 'info':
      return '提示';
    case 'warning':
      return '注意';
    case 'error':
      return '处理建议';
  }
}

function formatExecutionStatus(status: ExecutionStatus): string {
  switch (status) {
    case 'idle':
      return '未开始';
    case 'running':
      return '执行中';
    case 'success':
      return '已完成';
    case 'partial':
      return '部分完成';
    case 'failed':
      return '执行失败';
  }
}

function formatScanStatus(status: string): string {
  switch (status) {
    case 'idle':
      return '未识别';
    case 'loading':
      return '识别中';
    case 'success':
      return '识别完成';
    case 'failed':
      return '识别失败';
    default:
      return status;
  }
}

function formatGenerationStatus(status: GenerationStatus): string {
  switch (status) {
    case 'idle':
      return '待生成';
    case 'loading':
      return '生成中';
    case 'success':
      return '已生成';
    case 'failed':
      return '生成失败';
  }
}

function formatResultStatus(status: ChoiceExecutionResult['status']): string {
  switch (status) {
    case 'success':
      return '成功';
    case 'failed':
      return '失败';
    case 'skipped':
      return '已跳过';
    case 'manual_required':
      return '需手动处理';
  }
}

function formatReasonTags(tags: string[]): string {
  return tags
    .map((tag) => {
      if (tag.startsWith('position:')) {
        const key = tag.replace('position:', '') as keyof typeof POSITION_LABELS;
        return `位置偏好 ${POSITION_LABELS[key] ?? tag}`;
      }

      if (tag.startsWith('semantic:')) {
        const key = tag.replace('semantic:', '') as keyof typeof SEMANTIC_LABELS;
        return `语义偏好 ${SEMANTIC_LABELS[key] ?? tag}`;
      }

      switch (tag as Question['type']) {
        case 'single_choice':
          return '单选题';
        case 'multiple_choice':
          return '多选题';
        case 'scale_choice':
          return '量表题';
        case 'subjective_text':
          return '主观题';
        case 'unsupported':
          return '特殊题型';
        default:
          return tag;
      }
    })
    .join('、');
}

function buildScanSummary({
  scanStatus,
  featureLocked,
  questionCount,
  supportedChoiceCount,
  subjectiveCount,
  unsupportedCount
}: {
  scanStatus: 'idle' | 'loading' | 'success' | 'failed';
  featureLocked: boolean;
  questionCount: number;
  supportedChoiceCount: number;
  subjectiveCount: number;
  unsupportedCount: number;
}) {
  if (featureLocked) {
    return {
      title: '先激活卡密，再开始识别页面',
      detail: '激活后就可以读取当前问卷，并使用自动填写和 AI 回答功能。'
    };
  }

  if (scanStatus === 'loading') {
    return {
      title: '正在读取当前问卷结构',
      detail: '等识别完成后，这里会告诉你当前页可以自动处理哪些题目。'
    };
  }

  if (scanStatus === 'failed') {
    return {
      title: '建议先处理识别问题',
      detail: '优先按上方提示刷新页面或重新打开插件，等题目识别出来后再执行自动填写。'
    };
  }

  if (scanStatus === 'success' && questionCount > 0) {
    if (supportedChoiceCount > 0) {
      return {
        title: '可以先自动填写选择题',
        detail: `当前共识别到 ${questionCount} 题，其中 ${supportedChoiceCount} 题可自动处理，${subjectiveCount} 题可用 AI 辅助。`
      };
    }

    return {
      title: '本页暂时更适合人工处理',
      detail: `当前共识别到 ${questionCount} 题，但 ${unsupportedCount} 题暂不支持自动填写，可以结合下方调试信息继续优化兼容。`
    };
  }

  return {
    title: '先点击“识别当前页面”',
    detail: '识别成功后，插件会把当前页的选择题、主观题和不支持题型分开展示出来。'
  };
}

function buildFailureNotice(error: string): ScanNotice {
  const detail = error.trim() || '当前页面暂时无法识别题目。';

  return {
    level: 'error',
    title: '当前页面还不能正常识别',
    detail,
    actions: [
      '先刷新问卷页面，再重新点击“识别当前页面”',
      '如果刚安装、更新或切换过插件，请关闭后重新打开插件',
      '确认当前页已经进入答题区域，并且题目已经完整加载出来'
    ]
  };
}

function formatLicenseStatus(status: LicenseStatus): string {
  switch (status) {
    case 'active':
      return '已激活';
    case 'expired':
      return '已过期';
    case 'inactive':
      return '未激活';
  }
}

function formatDateTime(value?: string): string {
  if (!value) {
    return '-';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);
}
