// Replaces action-helpers' `audited` in tests of the actions: runs the change and
// reports successful ones to `audit`. tests/audited.test.ts covers the real one.
type Work = (note: (update: { entityId?: string }) => void) => Promise<{ status: string }>;

export function auditedMock(audit: (...entry: unknown[]) => void) {
  return {
    audited: async (viewer: unknown, action: string, type: string, id: string, _details: unknown, work: Work) => {
      let entity = id;
      const result = await work((update) => { entity = update.entityId ?? entity; });
      if (result.status === "success") audit(viewer, action, type, entity);
      return result;
    },
    refused: (error: { code?: string }, reply: unknown) => {
      if (!error.code) throw new Error("no answer");
      return reply;
    },
  };
}
