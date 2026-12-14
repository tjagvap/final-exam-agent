import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AiResult, ApiConfig, ExamState, Question } from '../types'

interface StoreState {
  subject: string
  questions: Question[]
  exam: ExamState | null
  aiResults: Record<string, AiResult>
  apiConfig: ApiConfig

  setSubject: (s: string) => void
  addQuestions: (qs: Question[]) => void
  updateQuestion: (id: string, patch: Partial<Question>) => void
  deleteQuestion: (id: string) => void
  clearBank: () => void

  startExam: (paper: Question[], duration: number) => void
  setAnswer: (id: string, ans: string) => void
  toggleMark: (id: string) => void
  setCurrentIndex: (i: number) => void
  submitExam: () => void
  clearExam: () => void

  setAiResult: (id: string, r: AiResult) => void
  setAiResults: (map: Record<string, AiResult>) => void

  setApiConfig: (c: ApiConfig) => void
}

export const useStore = create<StoreState>()(
  persist(
    (set) => ({
      subject: '',
      questions: [],
      exam: null,
      aiResults: {},
      apiConfig: { baseURL: 'https://api.deepseek.com', apiKey: '', model: 'deepseek-chat' },

      setSubject: (s) => set({ subject: s }),
      addQuestions: (qs) => set((st) => ({ questions: [...st.questions, ...qs] })),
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
      clearBank: () => set({ questions: [] }),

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
      setCurrentIndex: (i) =>
        set((st) => (st.exam ? { exam: { ...st.exam, currentIndex: i } } : st)),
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

      setApiConfig: (c) => set({ apiConfig: c }),
    }),
    {
      name: 'exam-agent-store',
      // 不持久化考试作答（避免刷新作弊/状态错乱），仅持久化题库与配置
      partialize: (st) => ({
        subject: st.subject,
        questions: st.questions,
        apiConfig: st.apiConfig,
      }),
    },
  ),
)
