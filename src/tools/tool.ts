/**
 * The two kinds of tools. A read tool answers. A change tool first makes a plan and checks everything,
 * then does it. A dry run stops after the plan, so every change tool has one without extra code.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';

interface Description<Shape extends z.ZodRawShape> {
  readonly title: string;
  readonly description: string;
  readonly input: Shape;
}

interface ChangeDescription<Shape extends z.ZodRawShape> extends Description<Shape> {
  /** True when the change can overwrite something that people wrote. */
  readonly overwrites?: boolean;
}

export interface Plan {
  /** Completes the sentence "Dry run: this would ...". */
  readonly intent: string;
  readonly run: () => Promise<string>;
}

/** Strict: a misspelled field is an error, not a value that gets lost. */
const strict = (shape: z.ZodRawShape): z.ZodType => z.strictObject(shape);

type Input<Shape extends z.ZodRawShape> = z.output<z.ZodObject<Shape>>;

export const messageOf = (reason: unknown): string => (reason instanceof Error ? reason.message : String(reason));

const answer = (value: unknown) => ({
  content: [{ type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }]
});

export const registerReadTool = <Shape extends z.ZodRawShape>(
  server: McpServer,
  name: string,
  { title, description, input }: Description<Shape>,
  read: (input: Input<Shape>) => Promise<unknown>
): void => {
  server.registerTool(
    name,
    { title, description, inputSchema: strict(input), annotations: { readOnlyHint: true } },
    async (values) => answer(await read(values as Input<Shape>))
  );
};

const DRY_RUN_FIELD = z.boolean().default(false).describe('true: check everything, but only say what would change');

export const registerChangeTool = <Shape extends z.ZodRawShape>(
  server: McpServer,
  isAlwaysDryRun: boolean,
  name: string,
  { title, description, input, overwrites = false }: ChangeDescription<Shape>,
  makePlan: (input: Input<Shape>) => Promise<Plan>
): void => {
  server.registerTool(
    name,
    {
      title,
      description,
      inputSchema: strict({ ...input, dry_run: DRY_RUN_FIELD }),
      annotations: { readOnlyHint: false, destructiveHint: overwrites }
    },
    async (values) => {
      const { dry_run: isDryRun, ...rest } = values as Input<Shape> & { dry_run: boolean };
      const plan = await makePlan(rest as Input<Shape>);
      if (isAlwaysDryRun || isDryRun) return answer(`Dry run: this would ${plan.intent}. Nothing was changed.`);
      return answer(await plan.run());
    }
  );
};
