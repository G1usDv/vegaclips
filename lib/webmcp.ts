import {
  validateSubmission,
  blankSubmission,
  type Submission,
} from './domain.ts';
type ModelContext = {
  registerTool: (
    tool: {
      name: string;
      title: string;
      description: string;
      inputSchema: object;
      annotations: object;
      execute: (input: unknown) => Promise<unknown>;
    },
    options: { signal: AbortSignal },
  ) => void | Promise<void>;
};
declare global {
  interface Document {
    modelContext?: ModelContext;
  }
}
export function registerDraftTool(stage: (data: Submission) => void) {
  const context = document.modelContext;
  if (!context?.registerTool) return;
  const lifecycle = new AbortController();
  const tool = {
    name: 'stage_clip_link',
    title: 'Preparar indicação de clipe',
    description:
      'Preenche a etapa do clipe com um link e seu contexto. Não envia: os créditos, a autorização e a confirmação de envio continuam no formulário.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        context: { type: 'string' },
        source_url: { type: 'string' },
        category: {
          type: 'string',
          enum: ['Jogada', 'Reação', 'Engraçado', 'Inesperado'],
        },
        duration_seconds: { type: 'number', minimum: 1, maximum: 120 },
        highlight_seconds: { type: 'number', minimum: 0 },
      },
      required: [
        'title',
        'context',
        'source_url',
        'category',
        'duration_seconds',
        'highlight_seconds',
      ],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, untrustedContentHint: true },
    async execute(input: unknown) {
      if (!input || typeof input !== 'object')
        throw new Error('Informe os dados do clipe.');
      const allowed = [
        'title',
        'context',
        'source_url',
        'category',
        'duration_seconds',
        'highlight_seconds',
      ];
      if (Object.keys(input).some((k) => !allowed.includes(k)))
        throw new Error('Campo não suportado.');
      const data = validateSubmission(
        { ...blankSubmission(), ...input, source_kind: 'link' },
        false,
      );
      stage(data);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      return { staged: true, title: data.title, submitted: false };
    },
  };
  try {
    Promise.resolve(
      context.registerTool(tool, { signal: lifecycle.signal }),
    ).catch(() => {
      /* Optional browser capability; the form remains fully usable. */
    });
  } catch {
    /* Unsupported browser registry. */
  }
  return () => lifecycle.abort();
}
