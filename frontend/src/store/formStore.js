import { create } from 'zustand';
import { generateFormSchema } from '../services/api';

function createMessageId() {
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const useFormStore = create((set, get) => ({
  conversationId: null,
  formId: null,
  version: 0,
  schema: null,
  previousSchema: null,
  formData: {},
  messages: [],
  lastPrompt: '',
  isLoading: false,
  error: null,
  submittedData: null,

  setFormData: (nextData) => set({ formData: nextData }),

  setSubmittedData: (data) => set({ submittedData: data }),

  clearError: () => set({ error: null }),

  resetConversation: () =>
    set({
      conversationId: null,
      formId: null,
      version: 0,
      schema: null,
      previousSchema: null,
      formData: {},
      messages: [],
      lastPrompt: '',
      isLoading: false,
      error: null,
      submittedData: null,
    }),

  sendPrompt: async (rawPrompt) => {
    const prompt = String(rawPrompt || '').trim();
    if (!prompt || get().isLoading) return;

    const { conversationId, schema: currentSchema } = get();
    const userMessage = {
      id: createMessageId(),
      role: 'user',
      content: prompt,
      timestamp: new Date().toISOString(),
    };

    set((state) => ({
      messages: [...state.messages, userMessage],
      lastPrompt: prompt,
      isLoading: true,
      error: null,
      submittedData: null,
    }));

    try {
      const response = await generateFormSchema({ prompt, conversationId });

      if (response.status === 'clarification_needed') {
        const assistantMessage = {
          id: createMessageId(),
          role: 'assistant',
          kind: 'clarification',
          content: 'I need a few more details before generating your form:',
          questions: Array.isArray(response.questions) ? response.questions : [],
          timestamp: new Date().toISOString(),
        };

        set((state) => ({
          conversationId: response.conversationId || state.conversationId,
          messages: [...state.messages, assistantMessage],
          isLoading: false,
        }));
        return;
      }

      const nextSchema = response.schema;
      const nextPrevious =
        response.previousSchema !== undefined ? response.previousSchema : currentSchema;
      const fieldNames = nextSchema?.properties ? Object.keys(nextSchema.properties) : [];

      const assistantMessage = {
        id: createMessageId(),
        role: 'assistant',
        kind: 'schema',
        version: response.version,
        content:
          response.version === 1
            ? `Created "${nextSchema?.title || 'Untitled Form'}" with ${fieldNames.length} field${
                fieldNames.length === 1 ? '' : 's'
              }.`
            : `Updated form to version ${response.version} (${fieldNames.length} field${
                fieldNames.length === 1 ? '' : 's'
              }).`,
        fields: fieldNames,
        timestamp: new Date().toISOString(),
      };

      set((state) => ({
        conversationId: response.conversationId || response.formId || state.conversationId,
        formId: response.formId || response.conversationId || state.formId,
        version: response.version,
        previousSchema: nextPrevious,
        schema: nextSchema,
        messages: [...state.messages, assistantMessage],
        isLoading: false,
      }));
    } catch (error) {
      set((state) => ({
        error: error.message || 'Failed to generate form schema.',
        messages: [
          ...state.messages,
          {
            id: createMessageId(),
            role: 'assistant',
            kind: 'error',
            content: error.message || 'Failed to generate form schema.',
            timestamp: new Date().toISOString(),
          },
        ],
        isLoading: false,
      }));
    }
  },
}));
