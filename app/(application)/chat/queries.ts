import { gql } from "@apollo/client";

/**
 * GraphQL operations for the chat feature, colocated per
 * design/codebase-structure.md §1.1/§3.2 (work item 2.3, owner: orchestration).
 *
 * VERBATIM copies of the chat-consumed operations in queries/queries.ts —
 * identical operation names and selections — so Apollo observers of either
 * document instance refresh on `refetchQueries: ["GetAgentSessions"]`-style
 * string names. The monolith itself is untouched; chat simply stops importing
 * from it. The duplicate documents are intentional until the Tail work item
 * deletes the monolith's chat ops (codebase-structure §4 Wave 2.2).
 *
 * NOTE: UPDATE_AGENT_SESSION_ITEMS deliberately keeps the monolith's
 * (duplicated) operation name `UpdateAgentSessionTitle` — byte-identical copy
 * by contract; renaming it would silently break string-based refetch wiring
 * that targets the monolith's document.
 *
 * GET_CHUNK_BY_ID intentionally stays in the monolith — its only chat-side
 * consumer is the READ-ONLY components/ai-elements/response.tsx.
 */

// ---------------------------------------------------------------------------
// Shared field fragments (copied verbatim from queries/queries.ts)
// ---------------------------------------------------------------------------

const AGENT_FIELDS = `
id
name
model
feedback
suggestions_enabled
sandbox_enabled
memory
memory_config
instructions
welcomemessage
welcomemessage_translations
defaultagent
description
active
image
animation_idle
animation_responding
tools
skills
providerName
modelName
maxContextLength
authenticationInformation
systemInstructions
slug
category
streaming
capabilities {
  text
  images
  files
  audio
  video
}
created_by
rights_mode
RBAC {
      type
      users {
        id
        rights
      }
      roles {
        id
        rights
      }
}
createdAt
updatedAt
`;

const FEEDBACK_FIELDS = `
id
status
agent
description
session
score
user
createdAt
`;

const PROMPT_LIBRARY_FIELDS = `
  id
  name
  description
  content
  tags
  usage_count
  favorite_count
  assigned_agents
  rights_mode
  created_by
  createdAt
  updatedAt
  history
  RBAC {
    type
    users {
      id
      rights
    }
    roles {
      id
      rights
    }
  }
`;

const CONTEXT_PRESET_FIELDS = `
  id
  name
  description
  preset_items
  tags
  usage_count
  favorite_count
  rights_mode
  created_by
  createdAt
  updatedAt
  RBAC {
    type
    users {
      id
      rights
    }
    roles {
      id
      rights
    }
  }
`;

// ---------------------------------------------------------------------------
// Agents
// ---------------------------------------------------------------------------

export const GET_AGENTS = gql`
  query GetAgents(
    $page: Int!
    $limit: Int!
    $filters: [FilterAgent]
    $sort: SortBy = { field: "updatedAt", direction: DESC }
  ) {
    agentsPagination(
      page: $page
      limit: $limit
      sort: $sort
      filters: $filters
    ) {
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
      items {
        ${AGENT_FIELDS}
      }
    }
  }
`;

export const GET_AGENT_BY_ID = gql`
  query GetAgentById($id: ID!, $project: ID) {
    agentById(id: $id, project: $project) {
      ${AGENT_FIELDS}
    }
  }
`;

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

const CHAT_HISTORY_FIELDS = `
        createdAt
        updatedAt
        created_by
        user
        title
        agent
        project
        rights_mode
        session_items
        generating_since
        waiting_for_approval
        last_answer_at
        last_seen_at
        RBAC {
          type
          users {
            id
            rights
          }
          roles {
            id
            rights
          }
        }
        id
`;

export const GET_PINNED_CHATS = gql`
  query MyPinnedChats($agentId: ID!) {
    myPinnedChats(agentId: $agentId) {
      ${CHAT_HISTORY_FIELDS}
    }
  }
`;

export const SET_CHAT_PINNED = gql`
  mutation SetChatPinned($id: ID!, $pinned: Boolean!) {
    setChatPinned(id: $id, pinned: $pinned)
  }
`;

/**
 * The chat history's filters (useChatSessions): ONE agent's sessions, so a
 * Sidekick conversation never appears in another agent's history, and the
 * Sidekick panel's rail (the same hook, given the Sidekick agent) lists only
 * the Sidekick's. No owner filter: a session shared with the viewer comes back
 * under the backend's access rules like the viewer's own.
 *
 * Routine/workflow run sessions are left out: Knex compiles { eq: null } to
 * WHERE run IS NULL (see backend convert-graphql-filter-operator-to-pg-query).
 * New run sessions carry a non-null run; pre-existing ones (no backfill) still
 * have run = null and are not excluded.
 */
export function chatSessionFilters({
  agentId,
  search,
}: {
  agentId: string;
  search?: string;
}) {
  return {
    agent: { eq: agentId },
    run: { eq: null },
    ...(search && search.length >= 3 ? { title: { contains: search } } : {}),
  };
}

export const GET_AGENT_SESSIONS = gql`
  query GetAgentSessions(
    $page: Int!
    $limit: Int!
    $filters: [FilterAgent_session]
    $sort: SortBy = { field: "updatedAt", direction: DESC }
  ) {
    agent_sessionsPagination(
      page: $page
      limit: $limit
      sort: $sort
      filters: $filters
    ) {
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
      items {
        ${CHAT_HISTORY_FIELDS}
      }
    }
  }
`;

export const GET_AGENT_SESSION_BY_ID = gql`
  query GetAgentSessionById($id: ID!) {
    agent_sessionById(id: $id) {
      createdAt
      updatedAt
      user
      title
      agent
      created_by
      rights_mode
      session_items
      generating_since
      last_answer_at
      last_seen_at
      metadata
      project
      RBAC {
        type
        users {
          id
          rights
        }
        roles {
          id
          rights
        }
      }
      id
    }
  }
`;

export const GET_AGENT_MESSAGES = gql`
  query GetAgentSessionMessages(
    $page: Int!
    $limit: Int!
    $filters: [FilterAgent_message]
    $sort: SortBy = { field: "createdAt", direction: ASC }
  ) {
    agent_messagesPagination(
      page: $page
      limit: $limit
      sort: $sort
      filters: $filters
    ) {
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
      items {
        id
        session
        content
        createdAt
      }
    }
  }
`;

/**
 * Tells the server the viewer has this conversation open, which is what clears
 * the chat list's "answer waiting" marker. Deliberately NOT the generic
 * agent_sessionsUpdateOneById: the timestamp has to come from the server
 * clock, because it is compared against a server-stamped last_answer_at.
 */
export const MARK_SESSION_SEEN = gql`
  mutation AgentSessionMarkSeen($id: ID!) {
    agentSessionMarkSeen(id: $id)
  }
`;

export const CREATE_AGENT_SESSION = gql`
  mutation createAgentSession(
    $title: String
    $user: Float
    $agent: String
    $project: String
    $rights_mode: String
    $RBAC: RBACInput
  ) {
    agent_sessionsCreateOne(
      input: {
        agent: $agent
        user: $user
        project: $project
        title: $title
        rights_mode: $rights_mode
        RBAC: $RBAC
      }
    ) {
      item {
        id
      }
    }
  }
`;

export const REMOVE_AGENT_SESSION_BY_ID = gql`
  mutation RemoveAgentSessionById($id: ID!) {
    agent_sessionsRemoveOneById(id: $id) {
      id
    }
  }
`;

export const UPDATE_AGENT_SESSION_TITLE = gql`
  mutation UpdateAgentSessionTitle($id: ID!, $title: String) {
    agent_sessionsUpdateOneById(id: $id, input: { title: $title }) {
      item {
        id
        title
      }
    }
  }
`;

export const UPDATE_AGENT_SESSION_RBAC = gql`
  mutation UpdateAgentSessionRbac(
    $id: ID!
    $RBAC: RBACInput
    $rights_mode: String
  ) {
    agent_sessionsUpdateOneById(
      id: $id
      input: { rights_mode: $rights_mode, RBAC: $RBAC }
    ) {
      item {
        id
      }
    }
  }
`;

// NOTE: operation name `UpdateAgentSessionTitle` is a verbatim copy of the
// monolith's (pre-existing duplicate name) — see file header.
export const UPDATE_AGENT_SESSION_ITEMS = gql`
  mutation UpdateAgentSessionTitle($id: ID!, $session_items: JSON!) {
    agent_sessionsUpdateOneById(
      id: $id
      input: { session_items: $session_items }
    ) {
      item {
        id
        session_items
      }
    }
  }
`;

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export const GET_USER_BY_ID = gql`
  query GetUserById($id: ID!) {
    userById(id: $id) {
      id
      name
      firstname
      lastname
      email
    }
  }
`;

/**
 * Names of the people whose chats appear in a session list next to the
 * viewer's own (shared sessions). One request for all of them; needs read
 * access to users, which the caller checks before asking.
 */
export const GET_SESSION_OWNERS = gql`
  query GetSessionOwners($ids: [ID!]!) {
    userByIds(ids: $ids) {
      id
      name
      firstname
      lastname
      email
    }
  }
`;

// ---------------------------------------------------------------------------
// Prompts (composer ?promptId= deep link + prompt selector)
// ---------------------------------------------------------------------------

export const GET_PROMPT_BY_ID = gql`
  query GetPromptById($id: ID!) {
    prompt_library_itemById(id: $id) {
      ${PROMPT_LIBRARY_FIELDS}
    }
  }
`;

// ---------------------------------------------------------------------------
// Project files section (the session's project, files sidebar)
// ---------------------------------------------------------------------------

/** Only the name: the files sidebar heads its project section with it. */
export const GET_CHAT_PROJECT_NAME = gql`
  query GetChatProjectName($id: ID!) {
    projectById(id: $id) {
      id
      name
    }
  }
`;

// ---------------------------------------------------------------------------
// Feedback
// ---------------------------------------------------------------------------

export const CREATE_FEEDBACK = gql`
  mutation CreateFeedback($input: feedbackInput!) {
    feedbackCreateOne(input: $input) {
      item {
        ${FEEDBACK_FIELDS}
      }
    }
  }
`;

// ---------------------------------------------------------------------------
// Models (per-request model override)
// ---------------------------------------------------------------------------

export const GET_LITELLM_CATALOG = gql`
  query GetLiteLLMCatalog {
    litellmCatalog {
      model_name
      active
      upstream_model
      type
      tags
      brand
      region
      max_tokens
      max_input_tokens
      max_output_tokens
      supports_vision
      supports_function_calling
      supports_pdf_input
      supports_audio_input
      input_cost_per_million_tokens
      output_cost_per_million_tokens
    }
  }
`;

// ---------------------------------------------------------------------------
// Knowledge items (source deactivation — dynamic factory, hand-typed,
// codegen-excluded per codebase-structure D6)
// ---------------------------------------------------------------------------

export const UPDATE_ITEM = (context: string) => {
  return gql`
    mutation UpdateOneById${context}($id: ID!, $input: ${context}_itemsInput!) {
      ${context}_itemsUpdateOneById(id: $id, input: $input) {
        item {
          id
        }
        job
      }
    }
  `;
};

/**
 * Route-local delete mutation builder — byte-identical selection to
 * `DELETE_ITEM` in app/(application)/data/queries.ts (used by
 * items-table.tsx / use-item-editor.ts), duplicated here because the
 * eslint feature-isolation rule (codebase-structure §1.2) bans chat/
 * importing from the data/ feature. Used by RecalledMemories' "Forget".
 */
export const DELETE_MEMORY_ITEM = (context: string) => {
  return gql`
    mutation DeleteOneById${context}($id: ID!) {
      ${context}_itemsRemoveOneById(id: $id) {
        id
      }
    }
  `;
};

// ---------------------------------------------------------------------------
// Context presets (composer "Save context preset")
// ---------------------------------------------------------------------------

export const GET_CONTEXT_PRESETS = gql`
  query GetContextPresets(
    $page: Int!
    $limit: Int!
    $filters: [FilterContext_preset]
    $sort: SortBy = { field: "updatedAt", direction: DESC }
  ) {
    context_presetsPagination(
      page: $page
      limit: $limit
      sort: $sort
      filters: $filters
    ) {
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
      items {
        ${CONTEXT_PRESET_FIELDS}
      }
    }
  }
`;

export const CREATE_CONTEXT_PRESET = gql`
  mutation CreateContextPreset(
    $name: String!
    $description: String
    $preset_items: JSON!
    $tags: JSON
    $rights_mode: String!
    $RBAC: RBACInput
  ) {
    context_presetsCreateOne(
      input: {
        name: $name
        description: $description
        preset_items: $preset_items
        tags: $tags
        rights_mode: $rights_mode
        RBAC: $RBAC
      }
    ) {
      item {
        ${CONTEXT_PRESET_FIELDS}
      }
    }
  }
`;

export const UPDATE_CONTEXT_PRESET = gql`
  mutation UpdateContextPreset(
    $id: ID!
    $name: String
    $description: String
    $preset_items: JSON
    $tags: JSON
    $rights_mode: String
    $RBAC: RBACInput
  ) {
    context_presetsUpdateOneById(
      id: $id
      input: {
        name: $name
        description: $description
        preset_items: $preset_items
        tags: $tags
        rights_mode: $rights_mode
        RBAC: $RBAC
      }
    ) {
      item {
        ${CONTEXT_PRESET_FIELDS}
      }
    }
  }
`;

// ---------------------------------------------------------------------------
// Composer inline autocomplete (spec 2026-07-07): description enrichment for
// the "/" menu. NEW operation names (not monolith copies) — these are
// read-only catalogs, never refetch targets, so the verbatim-copy contract
// above does not apply.
// ---------------------------------------------------------------------------

export const GET_CHAT_TOOL_CATALOG = gql`
  query ChatToolCatalog($limit: Int, $page: Int) {
    tools(limit: $limit, page: $page) {
      items {
        id
        name
        description
      }
    }
  }
`;

export const GET_CHAT_SKILL_CATALOG = gql`
  query ChatSkillCatalog($page: Int!, $limit: Int!) {
    skillsPagination(page: $page, limit: $limit) {
      items {
        id
        name
        description
      }
    }
  }
`;

/**
 * Skills by name, for a card that is given a name where the file API needs an
 * id (the skill card's comparison with the previous version). The card keeps
 * only an exact, case-sensitive match; two rows are enough to tell "exactly
 * one" from "ambiguous".
 */
export const GET_CHAT_SKILL_BY_NAME = gql`
  query ChatSkillByName($name: String!) {
    skillsPagination(page: 1, limit: 2, filters: [{ name: { eq: $name } }]) {
      items {
        id
        name
      }
    }
  }
`;

// ---------------------------------------------------------------------------
// Memory (spec 2026-09-29 agent-memory-redesign, Task 11): the in-chat
// remember/update/forget cards read the memory context's `fields` +
// `configuration` (visibility default, type enum) and, for update/forget,
// the referenced item's current wording.
//
// Both queries below are colocated copies rather than imports from
// app/(application)/data/queries.ts: eslint's feature-isolation guardrail
// (eslint.config.mjs "no cross-feature imports") bans chat/** from reaching
// into data/**, so GET_ITEMS + PAGINATION_POSTFIX are duplicated here
// byte-identical to the data feature's copy (itself a verbatim copy of
// queries/queries.ts) rather than introducing a one-off shape. GET_CONTEXT_BY_ID
// below is deliberately NOT a copy of the data feature's version (which
// selects the much larger CONTEXT_FIELDS fragment) — it is a new, narrower
// operation name (ChatMemoryContext) per the "NEW operation names for
// read-only, never-refetched reads" convention above.
// ---------------------------------------------------------------------------

export const PAGINATION_POSTFIX = "_itemsPagination";

const MEMORY_ITEM_FIELDS = (fields: string[]) => `
id
name
description
tags
external_id
createdAt
embeddings_updated_at
last_processed_at
chunks_count
updatedAt
rights_mode
RBAC {
  type
  users {
    id
    rights
  }
  roles {
    id
    rights
  }
}
${fields.join("\n")}
`;

export const GET_ITEMS = (context: string, fields: string[]) => {
  const upperCaseContext = context.charAt(0).toUpperCase() + context.slice(1);
  return gql`
    query ${context}Pagination($page: Int!, $limit: Int!, $filters: [Filter${upperCaseContext}_items], $sort: SortBy = { field: "updatedAt", direction: DESC }) {
      ${context}${PAGINATION_POSTFIX}(page: $page, limit: $limit, filters: $filters, sort: $sort) {
        pageInfo {
          pageCount
          itemCount
          currentPage
          hasPreviousPage
          hasNextPage
        }
        items {
          ${MEMORY_ITEM_FIELDS(fields)}
        }
      }
    }
  `;
};

/**
 * "What <agent> remembers" panel (Task 13, spec §4.3): the current user's own
 * memory items, reusing GET_ITEMS above rather than a new query shape. The
 * MEMORY_ITEM_FIELDS fragment already selects id/name/rights_mode/createdAt —
 * passing them again in `fields` (mirroring memory-card.tsx's MemoryRef) is a
 * harmless duplicate GraphQL selection, not an error.
 */
export const MY_MEMORY_FIELDS = ["id", "name", "information", "type", "rights_mode", "created_by", "createdAt"];
export const GET_MY_MEMORIES = (contextId: string) => GET_ITEMS(contextId, MY_MEMORY_FIELDS);
export const myMemoriesKey = (contextId: string) => `${contextId}${PAGINATION_POSTFIX}`;

export const GET_CONTEXT_BY_ID = gql`
  query ChatMemoryContext($id: ID!) {
    contextById(id: $id) {
      id
      name
      fields
      configuration
      memoryBase {
        ok
        missing
      }
    }
  }
`;

/**
 * The skill card's "enable on this agent": the agent's skills column, with the
 * new skill appended. Sent stringified like the editor does (hooks.ts).
 */
export const ENABLE_SKILL_ON_AGENT = gql`
  mutation EnableSkillOnAgent($id: ID!, $skills: JSON) {
    agentsUpdateOneById(id: $id, input: { skills: $skills }) {
      item {
        id
        skills
      }
    }
  }
`;

/**
 * What the person reviewing a skill will approve: per request action the host
 * and each key's state. The skill is named by `skillId` or by its exact
 * `skillName`; `actionsYaml` is the file not saved yet. Null when the skill
 * has no request actions. Never carries a key value.
 */
export const SKILL_REQUEST_REVIEW = gql`
  query SkillRequestReview($skillId: ID, $skillName: String, $actionsYaml: String) {
    skillRequestReview(skillId: $skillId, skillName: $skillName, actionsYaml: $actionsYaml)
  }
`;
