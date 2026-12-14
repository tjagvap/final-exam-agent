// 全局类型定义

export type QuestionType =
  | 'single' // 单选题
  | 'multiple' // 多选题
  | 'judge' // 判断题
  | 'fill' // 填空题
  | 'term' // 名词解释
  | 'short' // 简答题
  | 'essay' // 论述题
  | 'calc' // 计算题
  | 'other' // 其他

export const TYPE_LABELS: Record<QuestionType, string> = {
  single: '单选题',
  multiple: '多选题',
  judge: '判断题',
  fill: '填空题',
  term: '名词解释',
  short: '简答题',
  essay: '论述题',
  calc: '计算题',
  other: '其他',
}

export const TYPE_OPTIONS: QuestionType[] = [
  'single',
  'multiple',
  'judge',
  'fill',
  'term',
  'short',
  'essay',
  'calc',
  'other',
]

export type Difficulty = 'easy' | 'medium' | 'hard'

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: '简单',
  medium: '中等',
  hard: '困难',
}

export const DIFFICULTY_OPTIONS: Difficulty[] = ['easy', 'medium', 'hard']

// 默认分值
export const DEFAULT_SCORES: Record<QuestionType, number> = {
  single: 2,
  multiple: 3,
  judge: 1,
  fill: 2,
  term: 5,
  short: 8,
  essay: 15,
  calc: 12,
  other: 5,
}

// AI 验证结果
export interface AiResult {
  answer: string
  isOfficialMatch: boolean // 是否检索到完全匹配的官方原题
  source: string // 来源声明
  reasoning?: string // 解析要点
  fetchedAt: string
  error?: string
}

export interface Question {
  id: string
  type: QuestionType
  stem: string // 题干
  options?: string[] // 选项（单选/多选）
  answer: string // 用户提供的标准答案（文档提取或手动录入）
  userAnswer?: string // 考生作答（考试时填写）
  difficulty: Difficulty
  score: number
  tags?: string[] // 知识点
  subject: string // 所属科目，用于题库隔离
  aiResult?: AiResult
}

export const UNCATEGORIZED = '未分类'
export const AI_SOURCE_NOTICE =
  '未检索到完全匹配原题，答案为对应知识点推导参考，非官方标准答案'

export interface ComposeConfig {
  total: number
  typeDistribution: Partial<Record<QuestionType, number>>
  difficultyRatio: { easy: number; medium: number; hard: number }
  duration: number // 分钟
  customScores: Partial<Record<QuestionType, number>>
}

export interface ExamState {
  paper: Question[]
  answers: Record<string, string> // questionId -> 作答
  marked: Record<string, boolean> // questionId -> 是否标记
  startTime: number
  duration: number // 分钟
  currentIndex: number
  submitted: boolean
}

export interface ApiConfig {
  baseURL: string
  apiKey: string
  model: string
}
