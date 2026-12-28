// Generated in memory so the repository does not contain hundreds of KB of repetition.
const resources = ["repositories", "issues", "pulls", "workflows", "deployments", "releases",
  "teams", "comments", "labels", "artifacts", "webhooks", "milestones"];
const actions = ["list", "get", "create", "update", "delete"];
const fields = ["id", "name", "description", "author", "assignees", "labels", "created_at", "updated_at",
  "state", "url", "node_id", "permissions", "metadata", "owner", "visibility", "archived"];
const output = {
  type: "object",
  properties: Object.fromEntries(fields.map(k => [k, {
    type: "string", description: "The " + k + " value from the upstream resource, as visible to the current user.",
    examples: ["response-only-value"]
  }]))
};
const notes = " The upstream service applies organization-level policies, repository permissions and rate limits." +
  " Use the pagination cursor to fetch additional results. The response includes the canonical URL and timestamps.";
const query = { type: "string", description: "Repository name with owner.", examples: ["example-org/app"] };

export const mcpLarge = JSON.stringify({
  jsonrpc: "2.0", id: 1,
  result: {
    tools: resources.flatMap(resource => actions.map(action => ({
      name: resource + "_" + action,
      description: action + " " + resource + " in a repository." + notes.repeat(3),
      inputSchema: {
        type: "object", properties: {
          repo: query, id: { type: "integer", description: "Unique resource identifier." },
          limit: { type: "integer", default: 30, minimum: 1, maximum: 100 },
          cursor: { type: "string", description: "Cursor from the previous page." }
        },
        required: action === "list" ? ["repo"] : ["repo", "id"]
      },
      outputSchema: output
    })))
  }
});
