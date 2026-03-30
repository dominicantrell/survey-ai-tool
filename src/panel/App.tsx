import { useEffect, useState } from 'react';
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
  type PageLanguageDetection,
  type Question,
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
  const [suggestions, setSuggestions] = useState<Record<string, SubjectiveSuggestion>>({});
  const [activeSubjectiveId, setActiveSubjectiveId] = useState('');
  const [detectedLanguage, setDetectedLanguage] = useState<PageLanguageDetection | null>(null);

  useEffect(() => {
    void loadSettings();
  }, []);

  async function loadSettings() {
    const response = await sendToBackground({ type: 'get_settings' });
    if (response.ok && response.type === 'get_settings') {
      setSettings(response.data);
    }
  }

  async function handleScanPage() {
    setScanStatus('loading');
    setScanError('');
    const response = await sendToActiveTab({ type: 'scan_page' });

    if (!response.ok) {
      setScanStatus('failed');
      setScanError(response.error);
      return;
    }

    if (response.type !== 'scan_page') {
      setScanStatus('failed');
      setScanError('识别响应类型不匹配');
      return;
    }

    setQuestions(response.data.questions);
    setScanStatus('success');
    setResults([]);
    setExecutionStatus('idle');
    setDetectedLanguage(response.data.detectedLanguage);
    setSettings((current) => ({
      ...current,
      answerLanguage: response.data.detectedLanguage.language
    }));
  }

  async function handleExecuteChoices() {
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

  const supportedChoices = questions.filter((question) =>
    ['single_choice', 'multiple_choice', 'scale_choice'].includes(question.type)
  );
  const subjectiveQuestions = questions.filter((question) => question.type === 'subjective_text');
  const unsupportedQuestions = questions.filter((question) => question.supportStatus === 'unsupported');

  return (
    <div className="app-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">问卷 AI 辅助工具</p>
          <h1>规则驱动的问卷填写助手</h1>
        </div>
        <button className="primary-button" onClick={handleScanPage}>
          {scanStatus === 'loading' ? '识别中...' : '识别当前页面'}
        </button>
      </header>

      <section className="panel-card">
        <h2>当前页概览</h2>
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
      </section>

      <section className="panel-card">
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
          disabled={scanStatus !== 'success' || supportedChoices.length === 0 || executionStatus === 'running'}
        >
          {executionStatus === 'running' ? '正在自动填写...' : '开始自动填写当前页选择题'}
        </button>

        <StatusLine
          title="执行状态"
          status={executionStatus}
          message={executionError || '执行后会在下方显示每道选择题的实际结果'}
        />

        <div className="result-list">
          {results.map((result) => (
            <article className="result-card" key={result.questionId}>
              <div className="result-head">
                <strong>{findQuestionTitle(questions, result.questionId)}</strong>
                <span className={`badge badge-${result.status}`}>{result.status}</span>
              </div>
              <p>实际选择：{result.actualSelections.join(' / ') || '无'}</p>
              <p>规则标签：{result.reasonTags.join('、')}</p>
              {result.errorMessage ? <p className="error-text">{result.errorMessage}</p> : null}
            </article>
          ))}
        </div>
      </section>

      <section className="panel-card">
        <h2>主观题 AI 辅助</h2>
        <p className="muted">
          当前输出语言：{LANGUAGE_LABELS[settings.answerLanguage]}
          {detectedLanguage
            ? ` · 页面识别：${LANGUAGE_LABELS[detectedLanguage.language]}（${formatConfidence(detectedLanguage.confidence)}，${formatLanguageSource(
                detectedLanguage.source
              )}）`
            : ''}
        </p>
        <div className="subjective-list">
          {subjectiveQuestions.length === 0 ? <p className="muted">当前页暂无可识别主观题</p> : null}
          {subjectiveQuestions.map((question) => {
            const suggestion = suggestions[question.id];
            return (
              <article className="subjective-card" key={question.id}>
                <div className="result-head">
                  <strong>{question.title}</strong>
                  <span className={`badge badge-${suggestion?.generationStatus ?? 'idle'}`}>
                    {suggestion?.generationStatus ?? 'idle'}
                  </span>
                </div>
                <div className="subjective-chat">
                  {(suggestion?.history ?? []).length === 0 ? (
                    <p className="muted">先生成初稿，之后可以继续输入要求，让 AI 按上下文改写。</p>
                  ) : (
                    (suggestion?.history ?? []).map((message, index) => (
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
                <div className="subjective-actions">
                  <button
                    className="secondary-button"
                    onClick={() => handleGenerateSubjective(question)}
                    disabled={activeSubjectiveId === question.id && suggestion?.generationStatus === 'loading'}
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
                    disabled={!suggestion?.suggestedAnswer}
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
              </article>
            );
          })}
        </div>
      </section>

      <section className="panel-card">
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

      <section className="panel-card">
        <h2>识别调试</h2>
        {questions.length === 0 ? <p className="muted">识别后会在这里显示每道题的类型、标题和状态</p> : null}
        <div className="result-list">
          {questions.map((question) => (
            <article className="result-card" key={question.id}>
              <div className="result-head">
                <strong>{question.title}</strong>
                <span className={`badge badge-${question.supportStatus}`}>{question.supportStatus}</span>
              </div>
              <p>类型：{question.type}</p>
              <p>选项数：{question.options.length}</p>
              <p>定位：{question.locator.selector}</p>
              <p className="muted">ID：{question.id}</p>
            </article>
          ))}
        </div>
      </section>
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

function StatusLine({
  title,
  status,
  message
}: {
  title: string;
  status: string;
  message: string;
}) {
  return (
    <div className="status-line">
      <span className={`badge badge-${status}`}>{title}: {status}</span>
      <p>{message}</p>
    </div>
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
