export type QuestionType =
  | 'single_choice'
  | 'multiple_choice'
  | 'scale_choice'
  | 'subjective_text'
  | 'unsupported';

export type SupportStatus = 'supported' | 'unsupported';

export type ExecutionStatus = 'idle' | 'running' | 'success' | 'partial' | 'failed';

export type ResultStatus = 'success' | 'failed' | 'skipped' | 'manual_required';

export type GenerationStatus = 'idle' | 'loading' | 'success' | 'failed';
export type SubjectiveChatRole = 'user' | 'assistant';
export type AnswerLanguage =
  | 'zh-CN'
  | 'en'
  | 'fr'
  | 'de'
  | 'es'
  | 'ja'
  | 'ko'
  | 'ru'
  | 'it';

export type PositionBias = 'front' | 'middle' | 'back' | 'uniform';
export type SemanticPreference = 'positive' | 'neutral' | 'conservative';
export type TimingProfile = 'slow' | 'standard' | 'fast';

export interface ChoiceRuleConfig {
  positionBias: PositionBias;
  semanticPreference: SemanticPreference;
  multiSelectCountRange: {
    min: number;
    max: number;
  };
  timingProfile: TimingProfile;
  extremeAvoidance: boolean;
}

export interface ElementLocator {
  selector: string;
  textHint?: string;
}

export interface QuestionOption {
  id: string;
  text: string;
  locator: ElementLocator;
  index: number;
}

export interface Question {
  id: string;
  index: number;
  type: QuestionType;
  title: string;
  options: QuestionOption[];
  required: boolean;
  locator: ElementLocator;
  supportStatus: SupportStatus;
}

export interface ChoiceExecutionResult {
  questionId: string;
  actualSelections: string[];
  status: ResultStatus;
  reasonTags: string[];
  errorMessage?: string;
}

export interface SubjectiveSuggestion {
  questionId: string;
  promptInput: string;
  suggestedAnswer: string;
  generationStatus: GenerationStatus;
  pendingInstruction?: string;
  history: SubjectiveChatMessage[];
  errorMessage?: string;
}

export interface SubjectiveChatMessage {
  role: SubjectiveChatRole;
  content: string;
}

export interface AppSettings {
  doubaoApiKey: string;
  doubaoModel: string;
  answerLanguage: AnswerLanguage;
}

export interface PageLanguageDetection {
  language: AnswerLanguage;
  confidence: 'high' | 'medium' | 'low';
  source: 'html_lang' | 'meta' | 'content';
}

export interface ScanPageResponse {
  questions: Question[];
  detectedLanguage: PageLanguageDetection;
}

export interface ExecuteChoiceRulesPayload {
  ruleConfig: ChoiceRuleConfig;
}

export interface GenerateSubjectiveAnswerPayload {
  question: Question;
  instruction?: string;
  history?: SubjectiveChatMessage[];
  currentAnswer?: string;
  answerLanguage?: AnswerLanguage;
}

export interface ApplySubjectiveAnswerPayload {
  questionId: string;
  answer: string;
}

export type PanelToContentMessage =
  | { type: 'scan_page' }
  | { type: 'execute_choice_rules'; payload: ExecuteChoiceRulesPayload }
  | { type: 'apply_subjective_answer'; payload: ApplySubjectiveAnswerPayload };

export type ContentToPanelResponse =
  | { ok: true; data: ScanPageResponse; type: 'scan_page' }
  | { ok: true; data: ChoiceExecutionResult[]; type: 'execute_choice_rules' }
  | { ok: true; data: { applied: true }; type: 'apply_subjective_answer' }
  | { ok: false; error: string; type: PanelToContentMessage['type'] };

export type PanelToBackgroundMessage =
  | { type: 'generate_subjective_answer'; payload: GenerateSubjectiveAnswerPayload }
  | { type: 'get_settings' }
  | { type: 'save_settings'; payload: AppSettings };

export type BackgroundResponse =
  | { ok: true; type: 'generate_subjective_answer'; data: SubjectiveSuggestion }
  | { ok: true; type: 'get_settings'; data: AppSettings }
  | { ok: true; type: 'save_settings'; data: AppSettings }
  | { ok: false; type: PanelToBackgroundMessage['type']; error: string };

export const DEFAULT_RULE_CONFIG: ChoiceRuleConfig = {
  positionBias: 'middle',
  semanticPreference: 'neutral',
  multiSelectCountRange: {
    min: 1,
    max: 2
  },
  timingProfile: 'standard',
  extremeAvoidance: true
};

export const DEFAULT_SETTINGS: AppSettings = {
  doubaoApiKey: '',
  doubaoModel: 'doubao-1-5-lite-32k-250115',
  answerLanguage: 'zh-CN'
};
