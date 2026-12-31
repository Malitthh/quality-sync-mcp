/**
 * Local ESLint rule: keeps comments short enough to be read.
 * A comment has at most 2 lines. A file header or class header may have 5.
 * Comments on lines that follow each other count as one comment.
 */
const MAX_LINES = 2;
const MAX_HEADER_LINES = 5;

/** Counts the lines that hold text, so the opening and closing marks of a block comment are free. */
const textLines = (comments) =>
  comments.flatMap(({ value }) => value.split('\n')).filter((line) => /[^\s*]/.test(line)).length;

function groupNeighbours(comments, standsAlone) {
  const groups = [];
  for (const comment of comments) {
    const previous = groups.at(-1)?.at(-1);
    const isNextLine = previous && comment.loc.start.line - previous.loc.end.line <= 1;
    if (isNextLine && standsAlone(previous) && standsAlone(comment)) groups.at(-1).push(comment);
    else groups.push([comment]);
  }
  return groups;
}

export default {
  meta: {
    type: 'layout',
    schema: [],
    messages: {
      tooLong: 'This comment has {{lines}} lines, the limit is {{limit}}. Say why in fewer words, or move it to docs/.'
    }
  },
  create(context) {
    const { sourceCode } = context;

    const standsAlone = (comment) => sourceCode.getTokenBefore(comment)?.loc.end.line !== comment.loc.start.line;

    const isHeader = (group) => {
      if (!sourceCode.getTokenBefore(group[0])) return true;
      let next = sourceCode.getTokenAfter(group.at(-1));
      while (next && ['export', 'default', 'abstract'].includes(next.value)) next = sourceCode.getTokenAfter(next);
      return next?.value === 'class';
    };

    return {
      Program() {
        for (const group of groupNeighbours(sourceCode.getAllComments(), standsAlone)) {
          const lines = textLines(group);
          const limit = isHeader(group) ? MAX_HEADER_LINES : MAX_LINES;
          if (lines > limit) {
            const loc = { start: group[0].loc.start, end: group.at(-1).loc.end };
            context.report({ loc, messageId: 'tooLong', data: { lines, limit } });
          }
        }
      }
    };
  }
};
