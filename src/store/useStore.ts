import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AiResult, ApiConfig, ExamState, Question } from '../types'
import { UNCATEGORIZED } from '../types'

interface StoreState {
  subjects: string[] // 所有科目列表
  currentSubject: string // 当前选中科目
  questions: Question[]
  exam: ExamState | null
  aiResults: Record<string, AiResult>
  apiConfig: ApiConfig

  addSubject: (s: string) => void
  setCurrentSubject: (s: string) => void
  deleteSubject: (s: string) => void

  addQuestions: (qs: Question[], subject?: string) => void
  updateQuestion: (id: string, patch: Partial<Question>) => void
  deleteQuestion: (id: string) => void
  clearBank: () => void // 清空当前科目

  startExam: (paper: Question[], duration: number) => void
  setAnswer: (id: string, ans: string) => void
  toggleMark: (id: string) => void
  setCurrentIndex: (i: number) => void
  submitExam: () => void
  clearExam: () => void

  setAiResult: (id: string, r: AiResult) => void
  setAiResults: (map: Record<string, AiResult>) => void
  setQuestionAiResult: (id: string, r: AiResult) => void

  setApiConfig: (c: ApiConfig) => void
}

const ensureSubject = (s: string | undefined): string => {
  const v = (s ?? '').trim()
  return v || UNCATEGORIZED
}

export const useStore = create<StoreState>()(
  persist(
    (set) => ({
      subjects: [UNCATEGORIZED],
      currentSubject: UNCATEGORIZED,
      questions: [],
      exam: null,
      aiResults: {},
      apiConfig: { baseURL: 'https://api.deepseek.com', apiKey: '', model: 'deepseek-chat' },

      addSubject: (s) =>
        set((st) => {
          const subj = ensureSubject(s)
          if (st.subjects.includes(subj)) return {}
          return { subjects: [...st.subjects, subj] }
        }),

      setCurrentSubject: (s) => set({ currentSubject: ensureSubject(s) }),

      deleteSubject: (s) =>
        set((st) => {
          const subj = ensureSubject(s)
          if (subj === UNCATEGORIZED) return {} // 未分类不可删
          return {
            subjects: st.subjects.filter((x) => x !== subj),
            questions: st.questions.map((q) =>
              q.subject === subj ? { ...q, subject: UNCATEGORIZED } : q,
            ),
            currentSubject: st.currentSubject === subj ? UNCATEGORIZED : st.currentSubject,
          }
        }),

      addQuestions: (qs, subject) =>
        set((st) => {
          const fallback = ensureSubject(subject || st.currentSubject)
          const withSubj = qs.map((q) => {
            const own = (q.subject ?? '').trim()
            return { ...q, subject: own || fallback }
          })
          const subjects = st.subjects.slice()
          for (const q of withSubj) {
            if (!subjects.includes(q.subject)) subjects.push(q.subject)
          }
          return { questions: [...st.questions, ...withSubj], subjects }
        }),

      updateQuestion: (id, patch) =>
        set((st) => ({
          questions: st.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)),
          exam: st.exam
            ? {
                ...st.exam,
                paper: st.exam.paper.map((q) => (q.id === id ? { ...q, ...patch } : q)),
              }
            : null,
        })),

      deleteQuestion: (id) =>
        set((st) => ({
          questions: st.questions.filter((q) => q.id !== id),
        })),

      clearBank: () =>
        set((st) => ({
          questions: st.questions.filter((q) => q.subject !== st.currentSubject),
        })),

      startExam: (paper, duration) =>
        set({
          exam: {
            paper,
            answers: {},
            marked: {},
            startTime: Date.now(),
            duration,
            currentIndex: 0,
            submitted: false,
          },
          aiResults: {},
        }),
      setAnswer: (id, ans) =>
        set((st) =>
          st.exam
            ? { exam: { ...st.exam, answers: { ...st.exam.answers, [id]: ans } } }
            : st,
        ),
      toggleMark: (id) =>
        set((st) =>
          st.exam
            ? {
                exam: {
                  ...st.exam,
                  marked: { ...st.exam.marked, [id]: !st.exam.marked[id] },
                },
              }
            : st,
        ),
      setCurrentIndex: (i) => set((st) => (st.exam ? { exam: { ...st.exam, currentIndex: i } } : st)),
      submitExam: () =>
        set((st) => {
          const ex = st.exam
          if (!ex) return st
          return {
            exam: {
              ...ex,
              submitted: true,
              paper: ex.paper.map((q) => ({
                ...q,
                userAnswer: ex.answers[q.id] ?? '',
              })),
            },
          }
        }),
      clearExam: () => set({ exam: null, aiResults: {} }),

      setAiResult: (id, r) =>
        set((st) => ({ aiResults: { ...st.aiResults, [id]: r } })),
      setAiResults: (map) => set({ aiResults: { ...map } }),

      // 把 AI 结果写回题目本身（持久化），并同步考试中的题目
      setQuestionAiResult: (id, r) =>
        set((st) => ({
          questions: st.questions.map((q) => (q.id === id ? { ...q, aiResult: r } : q)),
          exam: st.exam
            ? {
                ...st.exam,
                paper: st.exam.paper.map((q) => (q.id === id ? { ...q, aiResult: r } : q)),
              }
            : null,
        })),

      setApiConfig: (c) => set({ apiConfig: c }),
    }),
    {
      name: 'exam-agent-store',
      version: 1,
      // 旧数据迁移：题目无 subject 时补「未分类」，并汇总 subjects
      migrate: (persisted: any, version) => {
        if (version < 1) {
          const qs: Question[] = Array.isArray(persisted?.questions) ? persisted.questions : []
          const subjects = new Set<string>([UNCATEGORIZED])
          for (const q of qs) {
            q.subject = ensureSubject(q.subject)
            subjects.add(q.subject)
          }
          return {
            ...persisted,
            questions: qs,
            subjects: Array.from(subjects),
            currentSubject: ensureSubject(persisted?.currentSubject) || UNCATEGORIZED,
            // 旧版持久化了 exam/aiResults，显式剔除避免升级后残留旧考试记录
            exam: null,
            aiResults: {},
          }
        }
        return persisted
      },
      // 不持久化考试作答与临时 AI 结果，仅持久化题库、科目与配置
      partialize: (st) => ({
        subjects: st.subjects,
        currentSubject: st.currentSubject,
        questions: st.questions,
        apiConfig: st.apiConfig,
      }),
    },
  ),
)
