
import { gql } from "@apollo/client";

export const PAGINATION_POSTFIX = "_itemsPagination";
export const CREATE_ONE_POSTFIX = "_itemsCreateOne";

const CONTEXT_FIELDS = `
    id
    name
    description
    embedder {
      model
      queue
    }
    slug
    active
    fields
    configuration
    processor {
      name
      description
      queue
      trigger
      timeoutInSeconds
      generateEmbeddings
    }
    sources {
      id
      name
      description
      config {
        params {
          name
          description
          default
        }
        schedule
        queue
        retries
        backoff {
          type
          delay
        }
      }
    }
`;


/* 
Removed
 projects {
    id
    rights
  }
  From RBAC below
*/
const ITEM_FIELDS = (fields: string[]) => `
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

const USER_FIELDS = `
id
firstname
lastname
email
super_admin
personal_system_prompt
type
role
favourite_agents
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

export const GET_FEEDBACK = gql`
  query GetFeedback(
    $page: Int!
    $limit: Int!
    $filters: [FilterFeedback]
    $sort: SortBy = { field: "updatedAt", direction: DESC }
  ) {
    feedbackPagination(page: $page, limit: $limit, filters: $filters, sort: $sort) {
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
      items {
        ${FEEDBACK_FIELDS}
      }
    }
  }
`;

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
          createdAt
          updatedAt
          created_by
          user
          title
          agent
          project
          rights_mode
          session_items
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
  }
`;

export const GET_CONTEXTS = gql`
  query GetContexts {
    contexts {
      items {
        ${CONTEXT_FIELDS}
      }
    }
  }
`;

export const GET_CONTEXT_BY_ID = gql`
  query GetContextById($id: ID!) {
    contextById(id: $id) {
      ${CONTEXT_FIELDS}
    }
  }
`;

export const GET_ITEMS = (context: string, fields: string[]) => {
  const upperCaseContext = context.charAt(0).toUpperCase() + context.slice(1)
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
          ${ITEM_FIELDS(fields)}
        }
      }
    }
  `;
};

export const PROCESS_ITEM = (context: string) => {
  return gql`
    mutation ProcessItem${context}($item: ID!) {
      ${context}_itemsProcessItem(item: $item) {
        message
        results
        jobs
      }
    }
  `;
};

export const PROCESS_ITEMS = (context: string) => {
  const upperCaseContext = context.charAt(0).toUpperCase() + context.slice(1)
  return gql`
    mutation ${context}ProcessItems($limit: Int!, $filters: [Filter${upperCaseContext}_items], $sort: SortBy = { field: "updatedAt", direction: DESC }) {
      ${context}_itemsProcessItems(limit: $limit, filters: $filters, sort: $sort) {
        message
        results
        jobs
      }
    }
  `;
};

export const GET_ITEM_BY_ID = (context: string, fields: string[], chunks: boolean = false) => {
  return gql`
    query ${context}ById($id: ID!) {
      ${context}_itemsById(id: $id) {
        ${ITEM_FIELDS(fields)}
        ${chunks ? "chunks { chunk_content chunk_source chunk_index chunk_id chunk_created_at chunk_updated_at chunk_metadata }" : ""}
      }
    }
  `;
};

export const CREATE_ITEM = (context: string, fields?: string[]) => {
  return gql`
    mutation CreateOne${context}($input: ${context}_itemsInput!) {
      ${context}_itemsCreateOne(input: $input) {
        item {
          id
          name
          description
          ${fields?.length ? fields?.join("\n") : ""}
        }
        job
      }
    }
  `;
};

export const CREATE_FEEDBACK = gql`
  mutation CreateFeedback($input: feedbackInput!) {
    feedbackCreateOne(input: $input) {
      item {
        ${FEEDBACK_FIELDS}
      }
    }
  }
`;

export const DELETE_CHUNKS = (context: string) => {
  const upperCaseContext = context.charAt(0).toUpperCase() + context.slice(1)
  return gql`
    mutation DeleteChunks${context}($where: [Filter${upperCaseContext}_items], $limit: Int) {
      ${context}_itemsDeleteChunks(where: $where, limit: $limit) {
        items
        jobs
      }
    }
  `;
};

export const GENERATE_CHUNKS = (context: string) => {
  const upperCaseContext = context.charAt(0).toUpperCase() + context.slice(1)
  return gql`
    mutation GenerateChunks${context}($where: [Filter${upperCaseContext}_items], $limit: Int) {
      ${context}_itemsGenerateChunks(where: $where, limit: $limit) {
        items
        jobs
      }
    }
  `;
};

export const GET_CHUNK_BY_ID = (context: string) => {
  return gql`
    query GetChunkById${context}($id: ID!) {
      ${context}_itemsChunkById(id: $id) {
        chunk_id
        chunk_content
        chunk_index
        chunk_source
        chunk_metadata
        chunk_created_at
        chunk_updated_at
        item_id
        item_name
        item_external_id
        item_updated_at
        item_created_at
      }
    }
  `;
};

/**
 * A short-lived URL for the original document of a chunk, granted by item
 * access (not by where the object was uploaded). Null when the caller may not
 * read the item or the chunk has no original.
 */
export const GET_CHUNK_SOURCE_DOCUMENT = (context: string) => {
  return gql`
    query GetChunkSourceDocument${context}($id: ID!) {
      ${context}_itemsChunkSourceDocument(id: $id) {
        url
        filename
        page
      }
    }
  `;
};

export const EXECUTE_SOURCE = (context: string) => {
  return gql`
    mutation ExecuteSource${context}($source: ID!, $inputs: JSON!) {
      ${context}_itemsExecuteSource(source: $source, inputs: $inputs) {
        message
        jobs
        items
      }
    }
  `;
};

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

export const DELETE_ITEM = (context: string, fields: string[]) => {
  return gql`
    mutation DeleteOneById${context}($id: ID!) {
      ${context}_itemsRemoveOneById(id: $id) {
        id
        ${fields.join("\n")}
      }
    }
  `;
};

export const UPDATE_AGENT_SESSION_RBAC = gql`
  mutation UpdateAgentSessionRbac(
    $id: ID!
    $RBAC: RBACInput
    $rights_mode: String
  ) {
    agent_sessionsUpdateOneById(id: $id, input: { rights_mode: $rights_mode, RBAC: $RBAC }) {
      item {
        id
      }
    }
  }
`;

export const UPDATE_AGENT_SESSION_PROJECT = gql`
  mutation UpdateAgentSessionProject(
    $id: ID!
    $project: String
  ) {
    agent_sessionsUpdateOneById(id: $id, input: {project: $project}) {
      item {
        id
      }
    }
  }
`;

export const UPDATE_AGENT_SESSION_TITLE = gql`
  mutation UpdateAgentSessionTitle(
    $id: ID!
    $title: String
  ) {
    agent_sessionsUpdateOneById(id: $id, input: {title: $title}) {
      item {
        id
        title
      }
    }
  }
`;

export const UPDATE_AGENT_SESSION_ITEMS = gql`
  mutation UpdateAgentSessionTitle(
    $id: ID!
    $session_items: JSON!
  ) {
    agent_sessionsUpdateOneById(id: $id, input: {session_items: $session_items}) {
      item {
        id
        session_items
      }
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

export const GET_WORKFLOW_SCHEDULE = gql`
  query GetWorkflowSchedule($workflow: ID!) {
    workflowSchedule(workflow: $workflow) {
      id
      schedule
      next
      iteration
    }
  }
`;

export const UPSERT_WORKFLOW_SCHEDULE = gql`
  mutation UpsertWorkflowSchedule($workflow: ID!, $schedule: String!) {
    upsertWorkflowSchedule(workflow: $workflow, schedule: $schedule) {
      status
    }
  }
`;

export const DELETE_WORKFLOW_SCHEDULE = gql`
  mutation DeleteWorkflowSchedule($workflow: ID!) {
    deleteWorkflowSchedule(workflow: $workflow) {
      status
    }
  }
`;

export const DELETE_FEEDBACK = gql`
  mutation DeleteFeedback($id: ID!) {
    feedbackRemoveOneById(id: $id) {
      id
    }
  }
`;

export const GET_JOB_RESULTS = gql`
  query GetJobResults(
    $page: Int!
    $limit: Int!
    $filters: [FilterJob_result]
    $sort: SortBy = {
      field: "createdAt",
      direction: DESC
    }
  ) {
    job_resultsPagination(
      page: $page
      limit: $limit
      sort: $sort
      filters: $filters
    ) {
      items {
        job_id
        state
        error
        label
        result
        metadata
        createdAt
        updatedAt
        id
      }
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
    }
  }
`;

export const GET_JOB_RESULTS_LIGHT = gql`
  query GetJobResultsLight(
    $page: Int!
    $limit: Int!
    $filters: [FilterJob_result]
    $sort: SortBy = {
      field: "createdAt",
      direction: DESC
    }
  ) {
    job_resultsPagination(
      page: $page
      limit: $limit
      sort: $sort
      filters: $filters
    ) {
      items {
        id
        state
        label
        createdAt
      }
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
    }
  }
`;
export const GET_USER_ROLES = gql`
  query GetUserRoles($page: Int!, $limit: Int!) {
    rolesPagination(page: $page, limit: $limit) {
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
      items {
        id
        createdAt
        updatedAt
        agents
        knowledge
        workflows
        api
        variables
        users
        evals
        budget_management
        name
      }
    }
  }
`;
export const GET_USERS = gql`
  query GetUsers(
    $page: Int!
    $limit: Int!
    $filters: [FilterUser]
    $sort: SortBy
  ) {
    usersPagination(page: $page, limit: $limit, filters: $filters, sort: $sort) {
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
      items {
        id
        name
        firstname
        lastname
        email
        last_used
        createdAt
        type
        emailVerified
        super_admin
        scope_mode
        agent_ids
        role
        team
      }
    }
  }
`;

export const GET_TEAMS = gql`
  query GetTeams($page: Int!, $limit: Int!) {
    teamsPagination(page: $page, limit: $limit) {
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
      items {
        id
        createdAt
        updatedAt
        name
        description
      }
    }
  }
`;

export const GET_TEAM_BY_ID = gql`
  query GetTeamById($id: ID!) {
    teamById(id: $id) {
      id
      name
      description
      createdAt
      updatedAt
    }
  }
`;
export const GET_USER_ROLE_BY_ID = gql`
  query GetUserRoleById($id: ID!) {
    roleById(id: $id) {
      id
      name
      agents
      knowledge
      workflows
      api
      variables
      users
      createdAt
      updatedAt
    }
  }
`;
export const GET_JOB_RESULT_BY_ID = gql`
  query GetJobResultById($id: ID!) {
    job_resultById(id: $id) {
        id
        job_id
        state
        error
        label
        result
        metadata
        createdAt
        updatedAt
    }
  }
`;
export const GET_RERANKERS = gql`
  query GetRerankers {
    rerankers {
      items {
        id
        name
        description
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
export const GET_AGENTS_BY_IDS = gql`
  query GetAgentsByIds($ids: [ID!]!) {
    agentByIds(ids: $ids) {
      ${AGENT_FIELDS}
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
export const GET_AGENT_SESSION = gql`
  query GetAgentSession($filters: [FilterAgent_session]) {
    agent_sessionOne(filters: $filters) {
        createdAt
        project
        updatedAt
        user
        title
        agent
        id
    }
  }
`;

export const UPDATE_USER_BY_ID = gql`
    mutation UpdateUser(
      $email: String,
      $firstname: String,
      $anthropic_token: String,
      $personal_system_prompt: String,
      $super_admin: Boolean,
      $lastname: String,
      $role: String,
      $team: String,
      $favourite_agents: JSON,
      $id: ID!
     ) {
        usersUpdateOneById(id: $id, input: {
            email: $email,
            firstname: $firstname,
            anthropic_token: $anthropic_token,
            personal_system_prompt: $personal_system_prompt,
            super_admin: $super_admin,
            lastname: $lastname,
            role: $role,
            team: $team,
            favourite_agents: $favourite_agents
        }) {
          item {
            ${USER_FIELDS}
          }
        }
    }
`;
export const CREATE_API_USER = gql`
    mutation CreateUser(
      $firstname: String,
      $type: String,
      $apikey: String,
      $email: String,
      $role: String,
      $super_admin: Boolean,
      $scope_mode: String,
      $agent_ids: JSON
     ) {
      usersCreateOne(input: {
            firstname: $firstname,
            type: $type,
            apikey: $apikey,
            email: $email,
            role: $role,
            super_admin: $super_admin,
            scope_mode: $scope_mode,
            agent_ids: $agent_ids
        }) {
            item {
              id
            }
        }
    }
`;
export const UPDATE_USER_ROLE_BY_ID = gql`
  mutation UpdateUserRole(
    $id: ID!
    $name: String
    $agents: String
    $knowledge: String
    $workflows: String
    $api: String
    $variables: String
    $users: String
    $evals: String
    $budget_management: String
  ) {
    rolesUpdateOneById(
      id: $id
      input: {
        name: $name
        agents: $agents
        knowledge: $knowledge
        workflows: $workflows
        api: $api
        variables: $variables
        users: $users
        evals: $evals
        budget_management: $budget_management
      }
    ) {
        item {
          id
          createdAt
          agents
          api
          knowledge
          workflows
          variables
          users
          evals
          budget_management
        }
    }
  }
`;
export const GET_USER_BY_EMAIL = gql`
   query GetUserByEmail($email: String!) {
        userOne(filters: {email: $email}) {
            ${USER_FIELDS}
        }
    }
`;

export const CREATE_AGENT_SESSION = gql`
  mutation createAgentSession(
    $title: String,
    $user: Float
    $agent: String
    $project: String
    $rights_mode: String
    $RBAC: RBACInput
  ) {
    agent_sessionsCreateOne(
      input: { agent: $agent, user: $user, project: $project, title: $title, rights_mode: $rights_mode, RBAC: $RBAC }
    ) {
      item {
        id
      }
    }
  }
`;
export const CREATE_AGENT = gql`
  mutation createAgent(
    $name: String!
    $description: String!
    $rights_mode: String!
    $model: String
    $image: String
    $RBAC: RBACInput
  ) {
    agentsCreateOne(
      input: {
        name: $name
        description: $description
        rights_mode: $rights_mode
        model: $model
        image: $image
        RBAC: $RBAC
      }
    ) {
       item {
        id
        name
        description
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
       }
    }
  }
`;

export const COPY_AGENT_BY_ID = gql`
  mutation CopyAgentById($id: ID!) {
    agentsCopyOneById(id: $id) {
      item {
        id
      }
    }
  }
`;

export const GET_TOOLS = gql`
  query GetTools($search: String, $category: String, $limit: Int, $page: Int) {
    tools(search: $search, category: $category, limit: $limit, page: $page) {
      items {
        id
        name
        category
        description
        config
        type
      }
      total
      page
      limit
    }
  }
`;

export const GET_TOOL_CATEGORIES = gql`
  query GetToolCategories {
    toolCategories
  }
`;

export const UPDATE_AGENT_BY_ID = gql`
  mutation UpdateAgent(
    $id: ID!
    $name: String
    $feedback: Boolean
    $suggestions_enabled: Boolean
    $model: String
    $description: String
    $welcomemessage: String
    $defaultagent: Boolean
    $memory: String
    $instructions: String
    $rights_mode: String
    $animation_idle: String
    $animation_responding: String
    $category: String
    $tools: JSON
    $skills: JSON
    $active: Boolean
    $RBAC: RBACInput
  ) {
    agentsUpdateOneById(
      input: {
        name: $name
        feedback: $feedback
        suggestions_enabled: $suggestions_enabled
        model: $model
        description: $description
        welcomemessage: $welcomemessage
        defaultagent: $defaultagent
        memory: $memory
        category: $category
        instructions: $instructions
        animation_idle: $animation_idle
        animation_responding: $animation_responding
        rights_mode: $rights_mode
        active: $active
        tools: $tools
        skills: $skills
        RBAC: $RBAC
      }
      id: $id
    ) {
        item {
          id
          name
          description
          feedback
          suggestions_enabled
          welcomemessage
          defaultagent
          instructions
          memory
          category
          animation_idle
          animation_responding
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
        }
    }
  }
`;
export const CREATE_USER_ROLE = gql`
  mutation CreateUserRole($name: String!, $agents: String, $knowledge: String, $workflows: String, $variables: String, $users: String, $api: String, $evals: String, $budget_management: String) {
    rolesCreateOne(input: { name: $name, agents: $agents, knowledge: $knowledge, workflows: $workflows, variables: $variables, users: $users, api: $api, evals: $evals, budget_management: $budget_management}) {
        item {
          id
          createdAt
          agents
          api
          knowledge
          workflows
          variables
          users
          evals
          budget_management
          name
        }
    }
  }
`;

export const CREATE_TEAM = gql`
  mutation CreateTeam($name: String!, $description: String) {
    teamsCreateOne(input: { name: $name, description: $description }) {
      item {
        id
        createdAt
        updatedAt
        name
        description
      }
    }
  }
`;

export const UPDATE_TEAM_BY_ID = gql`
  mutation UpdateTeam($id: ID!, $name: String, $description: String) {
    teamsUpdateOneById(id: $id, input: { name: $name, description: $description }) {
      item {
        id
        createdAt
        updatedAt
        name
        description
      }
    }
  }
`;

export const REMOVE_TEAM_BY_ID = gql`
  mutation RemoveTeamById($id: ID!) {
    teamsRemoveOneById(id: $id) {
      id
    }
  }
`;

export const CREATE_USER = gql`
  mutation CreateUser($email: String!, $password: String, $type: String, $emailVerified: String) {
    usersCreateOne(input: { email: $email, password: $password, type: $type, emailVerified: $emailVerified }) {
        item {
          id
          createdAt
          emailVerified
          type
          name
        }
    }
  }
`;

export const RESET_USER_PASSWORD = gql`
  mutation ResetUserPassword($id: ID!, $password: String!) {
    usersUpdateOneById(id: $id, input: { password: $password }) {
      item {
        id
      }
    }
  }
`;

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

export const DELETE_EVAL_RUN_BY_ID = gql`
  mutation DeleteEvalRunById($id: ID!) {
    eval_runsRemoveOneById(id: $id) {
      id
    }
  }
`;

export const REMOVE_USER_BY_ID = gql`
  mutation RemoveUserById($id: ID!) {
    usersRemoveOneById(id: $id) {
      id
    }
  }
`;

export const REMOVE_JOB_RESULT_BY_ID = gql`
  mutation RemoveJobResultById($id: ID!) {
    job_resultsRemoveOneById(id: $id) {
      id
    }
  }
`;
export const REMOVE_USER_ROLE_BY_ID = gql`
  mutation RemoveUserRoleById($id: ID!) {
    rolesRemoveOneById(id: $id) {
      id
    }
  }
`;
export const REMOVE_AGENT_BY_ID = gql`
  mutation RemoveAgentById($id: ID!) {
    agentsRemoveOneById(id: $id) {
      id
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

export const GET_JOB_STATISTICS = gql`
  query GetJobStatistics($user: Float, $agent: String, $from: String, $to: String) {
    jobStatistics(user: $user, agent: $agent, from: $from, to: $to) {
      completedCount
      failedCount
      averageDuration
    }
  }
`;

/**
 * GET_VARIABLES_LIST — the list page query (Phase 4.5 redesign).
 *
 * Deliberately omits `value` from the selection set: secrets MUST NOT travel
 * to the browser to render rows (variables.md §3 / philosophy §9). The
 * detail-panel reveal fetches the value on demand through
 * GET_VARIABLE_VALUE with fetchPolicy: "no-cache".
 *
 * NOTE: `used_by` / `used_by_count` are not exposed by the backend yet
 * (Backend Backlog BE-1); the detail panel queries the optional
 * GET_VARIABLE_USAGE and degrades to "Usage unavailable" on field-missing.
 */
export const GET_VARIABLES_LIST = gql`
  query GetVariablesList(
    $page: Int!
    $limit: Int!
    $filters: [FilterVariable]
    $sort: SortBy = { field: "updatedAt", direction: DESC }
  ) {
    variablesPagination(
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
        name
        encrypted
        allow_skill_access
        createdAt
        updatedAt
      }
    }
  }
`;

/**
 * GET_VARIABLES_LITE — slim list for downstream consumers (stage-embedder,
 * agents editor) that need `{ id, name, encrypted }` to populate selects.
 * No pageInfo, no value, alphabetical sort.
 */
export const GET_VARIABLES_LITE = gql`
  query GetVariablesLite(
    $page: Int!
    $limit: Int!
    $filters: [FilterVariable]
  ) {
    variablesPagination(
      page: $page
      limit: $limit
      sort: { field: "name", direction: ASC }
      filters: $filters
    ) {
      items {
        id
        name
        encrypted
      }
    }
  }
`;

/**
 * Back-compat alias — kept until the consumer-builder migrates the
 * stage-embedder + agents-editor over to GET_VARIABLES_LITE. Avoids a
 * stranded import on a partial PR (Phase 4.5 plan, point 7).
 */
export const GET_VARIABLES = GET_VARIABLES_LIST;

/**
 * GET_VARIABLE_BY_ID — meta-only fetch for the detail panel + edit-page form
 * prefill (name + type). `value` is deliberately absent — values flow only
 * through GET_VARIABLE_VALUE under no-cache fetch policy.
 */
export const GET_VARIABLE_BY_ID = gql`
  query GetVariableById($id: ID!) {
    variableById(id: $id) {
      id
      name
      encrypted
      allow_skill_access
      createdAt
      updatedAt
    }
  }
`;

/**
 * GET_VARIABLE_VALUE — value-on-demand for SecretField reveal + copy and the
 * edit page's "Show current value" affordance. Consumers MUST pass
 * fetchPolicy: "no-cache" so the value never lands in Apollo's normalized
 * store between reveals.
 */
export const GET_VARIABLE_VALUE = gql`
  query GetVariableValue($id: ID!) {
    variableById(id: $id) {
      id
      value
    }
  }
`;

/**
 * GET_VARIABLE_USAGE — guarded by backend availability flag (Backend Backlog
 * BE-1). Until BE-1 lands the resolver returns null/errors on `used_by`; the
 * UI catches and renders the "Usage unavailable" state — never a fake "0
 * resources".
 */
export const GET_VARIABLE_USAGE = gql`
  query GetVariableUsage($id: ID!) {
    variableById(id: $id) {
      id
      used_by
    }
  }
`;

export const CREATE_VARIABLE = gql`
  mutation CreateVariable(
    $name: String!
    $value: String!
    $encrypted: Boolean
    $allow_skill_access: Boolean
  ) {
    variablesCreateOne(
      input: {
        name: $name
        value: $value
        encrypted: $encrypted
        allow_skill_access: $allow_skill_access
      }
    ) {
      item {
        id
        name
        value
        encrypted
        allow_skill_access
        createdAt
        updatedAt
      }
    }
  }
`;

// ───────────────────────── entity types (graph retrieval) ─────────────────────────

export const GET_ENTITY_TYPES = gql`
  query GetEntityTypes($context: String!) {
    entity_type_settingsPagination(page: 1, limit: 200, filters: { context: { eq: $context } }) {
      items {
        id
        name
        description
        active
        status
        createdAt
        updatedAt
      }
    }
  }
`;

/** Promote a suggested type into an active, configured type. */
export const PROMOTE_ENTITY_TYPE = gql`
  mutation PromoteEntityType($id: ID!) {
    entity_type_settingsUpdateOneById(
      id: $id
      input: { active: true, status: "active" }
    ) {
      item {
        id
      }
    }
  }
`;

export const CREATE_ENTITY_TYPE = gql`
  mutation CreateEntityType($name: String!, $description: String, $context: String!, $active: Boolean) {
    entity_type_settingsCreateOne(
      input: { name: $name, description: $description, context: $context, active: $active }
    ) {
      item {
        id
      }
    }
  }
`;

export const UPDATE_ENTITY_TYPE = gql`
  mutation UpdateEntityType($id: ID!, $name: String, $description: String, $active: Boolean) {
    entity_type_settingsUpdateOneById(
      id: $id
      input: { name: $name, description: $description, active: $active }
    ) {
      item {
        id
      }
    }
  }
`;

export const DELETE_ENTITY_TYPE = gql`
  mutation DeleteEntityType($id: ID!) {
    entity_type_settingsRemoveOneById(id: $id) {
      id
    }
  }
`;

export const GET_STALE_ENTITY_COUNT = (context: string) => gql`
  query StaleEntityCount${context} {
    ${context}_itemsStaleEntityCount
  }
`;

export const BACKFILL_ENTITIES = (context: string) => gql`
  mutation BackfillEntities${context}($onlyStale: Boolean, $limit: Int) {
    ${context}_itemsBackfillEntities(onlyStale: $onlyStale, limit: $limit) {
      processed
      skipped
    }
  }
`;

export const PURGE_ENTITY_TYPE = (context: string) => gql`
  mutation PurgeEntityType${context}($type: String!) {
    ${context}_itemsPurgeEntityType(type: $type) {
      removed
    }
  }
`;

/** Resolved entity-extraction model for a context (effective + source + overrides). */
export const GET_ENTITY_MODEL = (context: string) => gql`
  query EntityModel${context} {
    ${context}_itemsEntityModel {
      effectiveModel
      source
      databaseModel
      codeModel
    }
  }
`;

/** Entities linked to a single item (item detail page), with per-item mention count. */
export const GET_ENTITIES_FOR_ITEM = (context: string) => gql`
  query EntitiesForItem${context}($item: ID!) {
    ${context}_itemsEntitiesForItem(item: $item) {
      id
      type
      name
      mentions
    }
  }
`;

/** Extract + ingest entities for a single item (item detail "test" action). */
export const EXTRACT_ENTITIES_FOR_ITEM = (context: string) => gql`
  mutation ExtractEntities${context}($item: ID!) {
    ${context}_itemsExtractEntities(item: $item) {
      extracted
    }
  }
`;

/** Detach all entities from a single item (item detail "Detach all" action). */
export const DETACH_ENTITIES_FOR_ITEM = (context: string) => gql`
  mutation DetachEntities${context}($item: ID!) {
    ${context}_itemsDetachEntities(item: $item) {
      detached
    }
  }
`;

/** Set (or clear, with null) the UI-configured entity-extraction model. */
export const SET_ENTITY_MODEL = (context: string) => gql`
  mutation SetEntityModel${context}($model: String) {
    ${context}_itemsSetEntityModel(model: $model) {
      effectiveModel
      source
      databaseModel
      codeModel
    }
  }
`;

/**
 * UPDATE_VARIABLE — explicitly nullable `value` for value-unchanged semantics
 * (Phase 4.5 plan, point 6). When the user has not toggled "Replace value" the
 * frontend omits the `$value` variable; the backend treats undefined as
 * "unchanged" because the GraphQL `String` input has no bang.
 *
 * Selection set drops `value` — we never echo the secret back to the browser
 * on save (mirrors the cleanup of GET_VARIABLE_BY_ID).
 */
export const UPDATE_VARIABLE = gql`
  mutation UpdateVariable(
    $id: ID!
    $name: String
    $value: String
    $encrypted: Boolean
    $allow_skill_access: Boolean
  ) {
    variablesUpdateOneById(
      id: $id
      input: {
        name: $name
        value: $value
        encrypted: $encrypted
        allow_skill_access: $allow_skill_access
      }
    ) {
      item {
        id
        name
        encrypted
        allow_skill_access
        createdAt
        updatedAt
      }
    }
  }
`;

export const REMOVE_VARIABLE_BY_ID = gql`
  mutation RemoveVariableById($id: ID!) {
    variablesRemoveOneById(id: $id) {
      id
    }
  }
`;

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

export const GET_USERS_BY_IDS = gql`
  query GetUsersByIds($ids: [ID!]!) {
    userByIds(ids: $ids) {
      id
      name
      firstname
      lastname
      email
    }
  }
`;

export const GET_WORKFLOW_TEMPLATES = gql`
  query GetWorkflowTemplates(
    $page: Int!
    $limit: Int!
    $filters: [FilterWorkflow_template]
    $sort: SortBy = { field: "updatedAt", direction: DESC }
  ) {
    workflow_templatesPagination(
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
        agent
        name
        description
        rights_mode
        created_by
        steps_json
        variables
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
      }
    }
  }
`;

export const GET_WORKFLOW_TEMPLATE_BY_ID = gql`
  query GetWorkflowTemplateById($id: ID!) {
    workflow_templateById(id: $id) {
      id
      name
      agent
      description
      rights_mode
      steps_json
      variables
      createdAt
      updatedAt
    }
  }
`;

export const CREATE_WORKFLOW_TEMPLATE = gql`
  mutation CreateWorkflowTemplate(
    $name: String!
    $description: String
    $rights_mode: String!
    $RBAC: RBACInput
    $agent: String!
    $steps_json: JSON!
  ) {
    workflow_templatesCreateOne(
      input: {
        name: $name
        description: $description
        rights_mode: $rights_mode
        agent: $agent
        RBAC: $RBAC
        steps_json: $steps_json
      }
    ) {
      item {
        id
        name
        description
        rights_mode
        created_by
        variables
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
        steps_json
        createdAt
        agent
        updatedAt
      }
    }
  }
`;

export const UPDATE_WORKFLOW_TEMPLATE = gql`
  mutation UpdateWorkflowTemplate(
    $id: ID!
    $name: String
    $description: String
    $rights_mode: String
    $RBAC: RBACInput
    $steps_json: JSON
    $agent: String
  ) {
    workflow_templatesUpdateOneById(
      id: $id
      input: {
        name: $name
        description: $description
        rights_mode: $rights_mode
        RBAC: $RBAC
        steps_json: $steps_json
        agent: $agent
      }
    ) {
      item {
        id
        name
        description
        created_by
        rights_mode
        agent
        variables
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
        steps_json
        createdAt
        updatedAt
      }
    }
  }
`;

export const REMOVE_WORKFLOW_TEMPLATE_BY_ID = gql`
  mutation RemoveWorkflowTemplateById($id: ID!) {
    workflow_templatesRemoveOneById(id: $id) {
      id
    }
  }
`;

export const GET_JOB_STATISTICS_ENHANCED = gql`
  query GetJobStatisticsEnhanced($user: Float, $agent: String, $from: String, $to: String) {
    jobStatistics(user: $user, agent: $agent, from: $from, to: $to) {
      runningCount
      erroredCount
      completedCount
      failedCount
      averageDuration
    }
  }
`;

// Analytics Dashboard Queries

// Summary Cards Queries (24h vs 7-day average)
export const GET_AGENT_SESSIONS_STATISTICS = gql`
  query AgentSessionsStatistics($from: Date!, $to: Date!) {
    agent_sessionsStatistics(filters: {
      createdAt: { and: [{ gte: $from }, { lte: $to }] }
    }) {
      group
      value
    }
  }
`;

export const GET_WORKFLOW_RUNS_STATISTICS = gql`
  query WorkflowRunsStatistics($from: Date!, $to: Date!) {
    jobsStatistics(filters: {
      type: { eq: "workflow" }
      createdAt: { and: [{ gte: $from }, { lte: $to }] }
    }) {
      group
      value
    }
  }
`;

export const GET_EMBEDDING_JOBS_STATISTICS = gql`
  query EmbeddingJobsStatistics($from: Date!, $to: Date!) {
    jobsStatistics(filters: {
      type: { eq: "embedder" }
      createdAt: { and: [{ gte: $from }, { lte: $to }] }
    }) {
      group
      value
    }
  }
`;

export const GET_FUNCTION_CALLS_STATISTICS = gql`
  query FunctionCallsStatistics($from: Date!, $to: Date!) {
    trackingStatistics(limit: 10, filters: {
      type: { eq: TOOL_CALL }
      createdAt: { and: [{ gte: $from }, { lte: $to }] }
    }) {
      group
      value
    }
  }
`;

export const GET_AGENT_RUN_STATISTICS = gql`  
  query AgentCallsStatistics($from: Date!, $to: Date!) {
    trackingStatistics(limit: 10, filters: {
      type: { eq: AGENT_RUN }
      name: { eq: "count" }
      createdAt: { and: [{ gte: $from }, { lte: $to }] }
    }) {
      group
      value
    }
  }
`;

export const GET_TOKEN_USAGE_STATISTICS = gql`
  query TokenUsageStatistics($from: Date!, $to: Date!) {
    trackingStatistics(limit: 10, filters: {
      name: { in: ["inputTokens", "outputTokens"] }
      createdAt: { and: [{ gte: $from }, { lte: $to }] }
    }) {
      group
      value
    }
  }
`;


// Time Series Chart Query
// limit: 31 covers up to a 30-day range at day granularity (legacy — the
// redesigned /analytics is LiteLLM-driven; this query stays for any
// pre-redesign consumers still in tree).
export const GET_TIME_SERIES_STATISTICS = gql`
  query TimeSeriesStatistics($type: typeEnum!, $from: Date!, $to: Date!, $names: [String!]) {
    trackingStatistics(
      groupBy: "createdAt"
      limit: 31
      filters: {
        type: { eq: $type }
        createdAt: { and: [{ gte: $from }, { lte: $to }] }
        name: { in: $names }
      }
    ) {
      group
      value
    }
  }
`;

// limit: 10 — the leaderboard rows now match the doc's "top 10" promise
// (analytics.md bug 2.f / UX#8; RankedList default maxEntries = 10).
export const GET_USER_STATISTICS = gql`
query UserStatistics($from: Date!, $to: Date!, $names: [String!]) {
  trackingStatistics(
    groupBy: "user"
    limit: 10
    filters: {
      type: { eq: AGENT_RUN }
      createdAt: { and: [{ gte: $from }, { lte: $to }] }
      name: { in: $names }
    }
  ) {
    group
    value
  }
}
`;

export const GET_PROJECT_STATISTICS = gql`
query ProjectStatistics($from: Date!, $to: Date!, $names: [String!]) {
  trackingStatistics(
    groupBy: "project"
    limit: 10
    filters: {
      type: { eq: AGENT_RUN }
      createdAt: { and: [{ gte: $from }, { lte: $to }] }
      name: { in: $names }
    }
  ) {
    group
    value
  }
}
`;

export const GET_AGENT_STATISTICS = gql`
query AgentStatistics($from: Date!, $to: Date!, $names: [String!]) {
  trackingStatistics(
    groupBy: "label"
    limit: 10
    filters: {
      type: { eq: AGENT_RUN }
      name: { in: $names }
      createdAt: { and: [{ gte: $from }, { lte: $to }] }
    }
  ) {
    group
    value
  }
}
`;

export const GET_USER_NAME_BY_ID = gql`
  query GetUserNameById($id: ID!) {
    userById(id: $id) {
      name
    }
  }
`;

export const GET_PROJECT_NAME_BY_ID = gql`
  query GetProjectNameById($id: ID!) {
    projectById(id: $id) {
      name
    }
  }
`;

// Donut Chart Query  
export const GET_DONUT_STATISTICS = gql`
  query DonutStatistics($type: typeEnum!, $groupBy: String!, $from: Date!, $to: Date!, $names: [String!]) {
    trackingStatistics(
      groupBy: $groupBy
      limit: 10
      filters: {
        type: { eq: $type }
        name: { in: $names }
        createdAt: { and: [{ gte: $from }, { lte: $to }] }
      }
    ) {
      group
      value
    }
  }
`;

const PROJECT_FIELDS = `
  id
  name
  description
  image
  custom_instructions
  rights_mode
  created_by
  createdAt
  updatedAt
  project_items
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

export const GET_PROJECTS = gql`
  query GetProjects(
    $page: Int!
    $limit: Int!
    $filters: [FilterProject]
    $sort: SortBy = { field: "updatedAt", direction: DESC }
  ) {
    projectsPagination(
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
        ${PROJECT_FIELDS}
      }
    }
  }
`;

export const GET_PROJECTS_BY_IDS = gql`
  query GetProjectsByIds($ids: [ID!]!) {
    projectByIds(ids: $ids) {
      ${PROJECT_FIELDS}
    }
  }
`;

export const GET_PROJECT_BY_ID = gql`
  query GetProjectById($id: ID!) {
    projectById(id: $id) {
      ${PROJECT_FIELDS}
    }
  }
`;

export const UPDATE_USER_FAVOURITE_PROJECTS = gql`
  mutation UpdateUserFavouriteProjects($id: ID!, $favourite_projects: JSON) {
    usersUpdateOne(input: { favourite_projects: $favourite_projects }, filter: { id: $id }) {
      item {
        id
        favourite_projects
      }
    }
  }
`;

export const CREATE_PROJECT = gql`
  mutation CreateProject($input: projectInput!) {
    projectsCreateOne(input: $input) {
      item {
        ${PROJECT_FIELDS}
      }
    }
  }
`;

export const UPDATE_PROJECT = gql`
  mutation UpdateProject($id: ID!, $input: projectInput!) {
    projectsUpdateOneById(id: $id, input: $input) {
      item {
        ${PROJECT_FIELDS}
      }
    }
  }
`;

export const DELETE_PROJECT = gql`
  mutation DeleteProject($id: ID!) {
    projectsRemoveOneById(id: $id) {
      id
      name
    }
  }
`;

// ============================================
// EVAL-RELATED QUERIES
// ============================================

const TEST_CASE_FIELDS = `
  id
  name
  description
  inputs
  expected_output
  expected_tools
  expected_knowledge_sources
  expected_agent_tools
  eval_set_id
  createdAt
  updatedAt
`;

const EVAL_SET_FIELDS = `
  id
  name
  description
  createdAt
  updatedAt
`;

const EVAL_RUN_FIELDS = `
  id
  name
  eval_set_id
  agent_id
  eval_functions
  config
  scoring_method
  pass_threshold
  test_case_ids
  createdAt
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
`;

// Test Cases
export const GET_TEST_CASES = gql`
  query GetTestCases(
    $page: Int!
    $limit: Int!
    $filters: [FilterTest_case]
  ) {
    test_casesPagination(page: $page, limit: $limit, filters: $filters) {
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
      items {
        ${TEST_CASE_FIELDS}
      }
    }
  }
`;

export const GET_TEST_CASE_BY_ID = gql`
  query GetTestCaseById($id: ID!) {
    test_caseById(id: $id) {
      ${TEST_CASE_FIELDS}
    }
  }
`;

export const CREATE_TEST_CASE = gql`
  mutation CreateTestCase($data: test_caseInput!) {
    test_casesCreateOne(input: $data) {
      item {
        ${TEST_CASE_FIELDS}
      }
    }
  }
`;

export const UPDATE_TEST_CASE = gql`
  mutation UpdateTestCase($id: ID!, $data: test_caseInput!) {
    test_casesUpdateOneById(id: $id, input: $data) {
      item {
        ${TEST_CASE_FIELDS}
      }
    }
  }
`;

export const DELETE_TEST_CASE = gql`
  mutation DeleteTestCase($id: ID!) {
    test_casesRemoveOneById(id: $id) {
      id
      name
    }
  }
`;

// Eval Sets
export const GET_EVAL_SETS = gql`
  query GetEvalSets(
    $page: Int!
    $limit: Int!
    $filters: [FilterEval_set]
  ) {
    eval_setsPagination(page: $page, limit: $limit, filters: $filters) {
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
      items {
        ${EVAL_SET_FIELDS}
      }
    }
  }
`;

const EVAL_FIELDS = `
  id
  name
  description
  config {
    name
    description
  }
  llm
`;

export const GET_EVAL_FUNCTIONS = gql`
  query GetEvals {
    evals {
      items {
        ${EVAL_FIELDS}
      }
    }
  }
`;

export const GET_EVAL_SET_BY_ID = gql`
  query GetEvalSetById($id: ID!) {
    eval_setById(id: $id) {
      ${EVAL_SET_FIELDS}
    }
  }
`;

export const CREATE_EVAL_SET = gql`
  mutation CreateEvalSet($data: eval_setInput!) {
    eval_setsCreateOne(input: $data) {
      item {
        ${EVAL_SET_FIELDS}
      }
    }
  }
`;

export const UPDATE_EVAL_SET = gql`
  mutation UpdateEvalSet($id: ID!, $data: eval_setInput!) {
    eval_setsUpdateOneById(id: $id, input: $data) {
      item {
        ${EVAL_SET_FIELDS}
      }
    }
  }
`;

export const DELETE_EVAL_SET = gql`
  mutation DeleteEvalSet($id: ID!) {
    eval_setsRemoveOneById(id: $id) {
      id
      name
    }
  }
`;

// Eval Runs
export const GET_EVAL_RUNS = gql`
  query GetEvalRuns(
    $page: Int!
    $limit: Int!
    $filters: [FilterEval_run]
  ) {
    eval_runsPagination(page: $page, limit: $limit, filters: $filters) {
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
      items {
        ${EVAL_RUN_FIELDS}
      }
    }
  }
`;

export const GET_EVAL_RUN_BY_ID = gql`
  query GetEvalRunById($id: ID!) {
    eval_runById(id: $id) {
      ${EVAL_RUN_FIELDS}
    }
  }
`;

export const CREATE_EVAL_RUN = gql`
  mutation CreateEvalRun($data: eval_runInput!) {
    eval_runsCreateOne(input: $data) {
      item {
        ${EVAL_RUN_FIELDS}
      }
    }
  }
`;

export const GET_QUEUE = gql`
  query GetQueue($queue: QueueEnum!) {
    queue(queue: $queue) {
      name
      concurrency {
        worker
        queue
      }
      timeoutInSeconds
      ratelimit
      isMaxed
      isPaused
      jobs {
        paused
        completed
        failed
        waiting
        active
        delayed
      }
    }
  }
`;

export const GET_JOBS = gql`
  query GetJobs($queue: QueueEnum!, $statusses: [JobStateEnum!], $page: Int, $limit: Int) {
    jobs(queue: $queue, statusses: $statusses, page: $page, limit: $limit) {
      items {
        name
        id
        returnvalue
        stacktrace
        failedReason
        processedOn
        finishedOn
        attemptsMade
        state
        data
        timestamp
      }
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
    }
  }
`;

export const DELETE_JOB = gql`
  mutation DeleteJob($queue: QueueEnum!, $id: String!) {
    deleteJob(queue: $queue, id: $id) {
      success
    }
  }
`;

export const PAUSE_QUEUE = gql`
  mutation PauseQueue($queue: QueueEnum!) {
    pauseQueue(queue: $queue) {
      success
    }
  }
`;

export const RESUME_QUEUE = gql`
  mutation ResumeQueue($queue: QueueEnum!) {
    resumeQueue(queue: $queue) {
      success
    }
  }
`;

export const DRAIN_QUEUE = gql`
  mutation DrainQueue($queue: QueueEnum!) {
    drainQueue(queue: $queue) {
      success
    }
  }
`;

export const RUN_EVAL = gql`
  mutation RunEval($id: ID!, $test_case_ids: [ID!]) {
    runEval(id: $id, test_case_ids: $test_case_ids) {
      jobs
      count
    }
  }
`;

export const RUN_WORKFLOW = gql`
  mutation RunWorkflow($id: ID!, $variables: JSON!) {
    runWorkflow(id: $id, variables: $variables) {
      result
      job
      metadata
    }
  }
`;

export const UPDATE_EVAL_RUN = gql`
  mutation UpdateEvalRun($id: ID!, $data: eval_runInput!) {
    eval_runsUpdateOneById(id: $id, input: $data) {
      item {
        ${EVAL_RUN_FIELDS}
      }
    }
  }
`;

export const DELETE_EVAL_RUN = gql`
  mutation DeleteEvalRun($id: ID!) {
    eval_runsRemoveOneById(id: $id) {
      id
    }
  }
`;

const PLATFORM_CONFIGURATION_FIELDS = `
  id
  config_key
  config_value
  description
  createdAt
  updatedAt
`;

export const GET_PLATFORM_CONFIGURATIONS = gql`
  query GetPlatformConfigurations {
    platform_configurationsPagination {
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
      items {
        ${PLATFORM_CONFIGURATION_FIELDS}
      }
    }
  }
`;

export const GET_PLATFORM_CONFIGURATION_BY_KEY = gql`
  query GetPlatformConfigurationByKey($config_key: FilterOperatorString!) {
    platform_configurationsPagination(page: 1, limit: 1, filters: { config_key: $config_key }) {
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
      items {
        ${PLATFORM_CONFIGURATION_FIELDS}
      }
    }
  }
`;

export const CREATE_PLATFORM_CONFIGURATION = gql`
  mutation CreatePlatformConfiguration($data: platform_configurationInput!) {
    platform_configurationsCreateOne(input: $data) {
      item {
        ${PLATFORM_CONFIGURATION_FIELDS}
      }
    }
  }
`;

export const UPDATE_PLATFORM_CONFIGURATION = gql`
  mutation UpdatePlatformConfiguration($id: ID!, $data: platform_configurationInput!) {
    platform_configurationsUpdateOneById(id: $id, input: $data) {
      item {
        ${PLATFORM_CONFIGURATION_FIELDS}
      }
    }
  }
`;

export const DELETE_PLATFORM_CONFIGURATION = gql`
  mutation DeletePlatformConfiguration($id: ID!) {
    platform_configurationsRemoveOneById(id: $id) {
      id
    }
  }
`;

// Image generation style queries — image styles are platform_configurations
// rows keyed `image_generation_style:<slug>`. They carry RBAC so we fetch
// the visibility fields needed by the picker (created_by, rights_mode, the
// resolved RBAC object) alongside config_value (markdown + name) and
// description.
const IMAGE_STYLE_FIELDS = `
  id
  config_key
  config_value
  description
  rights_mode
  created_by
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

export const GET_IMAGE_GENERATION_STYLES = gql`
  query GetImageGenerationStyles {
    platform_configurationsPagination(
      page: 1
      limit: 200
      filters: { config_key: { contains: "image_generation_style:" } }
    ) {
      pageInfo {
        itemCount
      }
      items {
        ${IMAGE_STYLE_FIELDS}
      }
    }
  }
`;

export const CREATE_IMAGE_GENERATION_STYLE = gql`
  mutation CreateImageGenerationStyle($data: platform_configurationInput!) {
    platform_configurationsCreateOne(input: $data) {
      item {
        ${IMAGE_STYLE_FIELDS}
      }
    }
  }
`;

export const UPDATE_IMAGE_GENERATION_STYLE = gql`
  mutation UpdateImageGenerationStyle($id: ID!, $data: platform_configurationInput!) {
    platform_configurationsUpdateOneById(id: $id, input: $data) {
      item {
        ${IMAGE_STYLE_FIELDS}
      }
    }
  }
`;

export const DELETE_IMAGE_GENERATION_STYLE = gql`
  mutation DeleteImageGenerationStyle($id: ID!) {
    platform_configurationsRemoveOneById(id: $id) {
      id
    }
  }
`;

// ============================================
// PROMPT LIBRARY QUERIES AND MUTATIONS
// ============================================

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

export const GET_PROMPTS = gql`
  query GetPrompts(
    $page: Int!
    $limit: Int!
    $filters: [FilterPrompt_library_item]
    $sort: SortBy = { field: "updatedAt", direction: DESC }
  ) {
    prompt_libraryPagination(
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
        ${PROMPT_LIBRARY_FIELDS}
      }
    }
  }
`;

export const GET_PROMPT_BY_ID = gql`
  query GetPromptById($id: ID!) {
    prompt_library_itemById(id: $id) {
      ${PROMPT_LIBRARY_FIELDS}
    }
  }
`;

export const CREATE_PROMPT = gql`
  mutation CreatePrompt(
    $name: String!
    $description: String
    $content: String!
    $tags: JSON
    $rights_mode: String!
    $RBAC: RBACInput
    $assigned_agents: JSON
  ) {
    prompt_libraryCreateOne(
      input: {
        name: $name
        description: $description
        content: $content
        tags: $tags
        rights_mode: $rights_mode
        RBAC: $RBAC
        assigned_agents: $assigned_agents
      }
    ) {
      item {
        ${PROMPT_LIBRARY_FIELDS}
      }
    }
  }
`;

export const UPDATE_PROMPT = gql`
  mutation UpdatePrompt(
    $id: ID!
    $name: String
    $description: String
    $content: String
    $tags: JSON
    $rights_mode: String
    $RBAC: RBACInput
    $assigned_agents: JSON
    $history: JSON
  ) {
    prompt_libraryUpdateOneById(
      id: $id
      input: {
        name: $name
        description: $description
        content: $content
        tags: $tags
        rights_mode: $rights_mode
        RBAC: $RBAC
        assigned_agents: $assigned_agents
        history: $history
      }
    ) {
      item {
        ${PROMPT_LIBRARY_FIELDS}
      }
    }
  }
`;

export const DELETE_PROMPT = gql`
  mutation DeletePrompt($id: ID!) {
    prompt_libraryRemoveOneById(id: $id) {
      id
    }
  }
`;

export const INCREMENT_PROMPT_USAGE = gql`
  mutation IncrementPromptUsage($id: ID!, $usage_count: Float!) {
    prompt_libraryUpdateOneById(
      id: $id
      input: { usage_count: $usage_count }
    ) {
      item {
        id
        usage_count
      }
    }
  }
`;

export const INCREMENT_PROMPT_FAVORITES = gql`
  mutation IncrementPromptFavorites($id: ID!, $favorite_count: Float!) {
    prompt_libraryUpdateOneById(
      id: $id
      input: { favorite_count: $favorite_count }
    ) {
      item {
        id
        favorite_count
      }
    }
  }
`;

// Prompt Favorites
const PROMPT_FAVORITE_FIELDS = `
  id
  user_id
  prompt_id
  createdAt
`;

export const GET_USER_PROMPT_FAVORITES = gql`
  query GetUserPromptFavorites($user_id: Float!) {
    prompt_favoritesPagination(
      filters: [{ user_id: { eq: $user_id } }]
    ) {
      items {
        ${PROMPT_FAVORITE_FIELDS}
      }
    }
  }
`;

export const CREATE_PROMPT_FAVORITE = gql`
  mutation CreatePromptFavorite($user_id: Float!, $prompt_id: String!) {
    prompt_favoritesCreateOne(
      input: { user_id: $user_id, prompt_id: $prompt_id }
    ) {
      item {
        ${PROMPT_FAVORITE_FIELDS}
      }
    }
  }
`;

export const DELETE_PROMPT_FAVORITE = gql`
  mutation DeletePromptFavorite($id: ID!) {
    prompt_favoritesRemoveOneById(id: $id) {
      id
    }
  }
`;

export const GET_UNIQUE_PROMPT_TAGS = gql`
  query GetUniquePromptTags {
    getUniquePromptTags
  }
`;

// ============================================
// CONTEXT PRESETS QUERIES AND MUTATIONS
// ============================================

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

export const GET_CONTEXT_PRESET_BY_ID = gql`
  query GetContextPresetById($id: ID!) {
    context_presetById(id: $id) {
      ${CONTEXT_PRESET_FIELDS}
    }
  }
`;

export const GET_CONTEXT_PRESETS_BY_IDS = gql`
  query GetContextPresetsByIds($ids: [ID!]!) {
    context_presetByIds(ids: $ids) {
      ${CONTEXT_PRESET_FIELDS}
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

export const DELETE_CONTEXT_PRESET = gql`
  mutation DeleteContextPreset($id: ID!) {
    context_presetsRemoveOneById(id: $id) {
      id
    }
  }
`;

export const INCREMENT_PRESET_USAGE = gql`
  mutation IncrementPresetUsage($id: ID!, $usage_count: Float!) {
    context_presetsUpdateOneById(
      id: $id
      input: { usage_count: $usage_count }
    ) {
      item {
        id
        usage_count
      }
    }
  }
`;

// ============================================
// SKILLS QUERIES AND MUTATIONS
// ============================================

const SKILL_FIELDS = `
  id
  name
  description
  s3folder
  tags
  usage_count
  favorite_count
  current_version
  history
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

export const GET_SKILLS = gql`
  query GetSkills(
    $page: Int!
    $limit: Int!
    $filters: [FilterSkill]
    $sort: SortBy = { field: "updatedAt", direction: DESC }
  ) {
    skillsPagination(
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
        ${SKILL_FIELDS}
      }
    }
  }
`;

export const GET_SKILL_BY_ID = gql`
  query GetSkillById($id: ID!) {
    skillById(id: $id) {
      ${SKILL_FIELDS}
    }
  }
`;

export const CREATE_SKILL = gql`
  mutation CreateSkill(
    $name: String!
    $description: String
    $tags: JSON
    $rights_mode: String!
    $RBAC: RBACInput
  ) {
    skillsCreateOne(
      input: {
        name: $name
        description: $description
        tags: $tags
        rights_mode: $rights_mode
        RBAC: $RBAC
      }
    ) {
      item {
        ${SKILL_FIELDS}
      }
    }
  }
`;

export const UPDATE_SKILL = gql`
  mutation UpdateSkill(
    $id: ID!
    $name: String
    $description: String
    $tags: JSON
    $rights_mode: String
    $RBAC: RBACInput
    $history: JSON
    $current_version: Float
  ) {
    skillsUpdateOneById(
      id: $id
      input: {
        name: $name
        description: $description
        tags: $tags
        rights_mode: $rights_mode
        RBAC: $RBAC
        history: $history
        current_version: $current_version
      }
    ) {
      item {
        ${SKILL_FIELDS}
      }
    }
  }
`;

export const DELETE_SKILL = gql`
  mutation DeleteSkill($id: ID!) {
    skillsRemoveOneById(id: $id) {
      id
    }
  }
`;

// ---------- Transcription jobs ----------

const TRANSCRIPTION_JOB_FIELDS = `
  id
  audio_s3key
  title
  status
  whisper_job_id
  language
  duration_seconds
  speakers
  project_id
  target_rights_mode
  target_rbac_users
  target_rbac_roles
  saved_item_id
  error
  rights_mode
  created_by
  createdAt
  updatedAt
`;

export const GET_TRANSCRIPTION_JOBS = gql`
  query GetTranscriptionJobs($filters: [FilterTranscription_job], $sort: SortBy = { field: "createdAt", direction: DESC }, $limit: Int = 50) {
    transcription_jobsPagination(page: 1, limit: $limit, sort: $sort, filters: $filters) {
      pageInfo {
        itemCount
      }
      items {
        ${TRANSCRIPTION_JOB_FIELDS}
      }
    }
  }
`;

export const GET_TRANSCRIPTION_JOB = gql`
  query GetTranscriptionJob($id: ID!) {
    transcription_jobById(id: $id) {
      ${TRANSCRIPTION_JOB_FIELDS}
      raw_segments
    }
  }
`;

export const START_TRANSCRIPTION_JOB = gql`
  mutation StartTranscriptionJob($input: TranscriptionJobStartInput!) {
    transcriptionJobStart(input: $input) {
      ${TRANSCRIPTION_JOB_FIELDS}
    }
  }
`;

export const FINALIZE_TRANSCRIPTION_JOB = gql`
  mutation FinalizeTranscriptionJob($id: ID!, $input: TranscriptionJobFinalizeInput!) {
    transcriptionJobFinalize(id: $id, input: $input) {
      job {
        ${TRANSCRIPTION_JOB_FIELDS}
      }
      item_id
    }
  }
`;

export const CANCEL_TRANSCRIPTION_JOB = gql`
  mutation CancelTranscriptionJob($id: ID!) {
    transcriptionJobCancel(id: $id) {
      ${TRANSCRIPTION_JOB_FIELDS}
    }
  }
`;

export const REMOVE_TRANSCRIPTION_JOB = gql`
  mutation RemoveTranscriptionJob($id: ID!) {
    transcription_jobsRemoveOneById(id: $id) {
      id
    }
  }
`;

// ─── Budget overview queries ────────────────────────────────────────────────
// Minimal per-entity lists with the computed `budget` field (resolved from
// LiteLLM server-side). Kept separate from the shared list queries so only the
// budgets page pays for the budget lookup.

const BUDGET_PAGE_INFO = `
  pageInfo {
    pageCount
    itemCount
    currentPage
    hasPreviousPage
    hasNextPage
  }
`;

export const GET_USERS_WITH_BUDGETS = gql`
  query GetUsersWithBudgets($page: Int!, $limit: Int!, $filters: [FilterUser]) {
    usersPagination(page: $page, limit: $limit, filters: $filters) {
      ${BUDGET_PAGE_INFO}
      items {
        id
        name
        firstname
        type
        lastname
        email
        budget
      }
    }
  }
`;

export const GET_ROLES_WITH_BUDGETS = gql`
  query GetRolesWithBudgets($page: Int!, $limit: Int!, $filters: [FilterRole]) {
    rolesPagination(page: $page, limit: $limit, filters: $filters) {
      ${BUDGET_PAGE_INFO}
      items {
        id
        name
        budget
      }
    }
  }
`;

export const GET_TEAMS_WITH_BUDGETS = gql`
  query GetTeamsWithBudgets($page: Int!, $limit: Int!, $filters: [FilterTeam]) {
    teamsPagination(page: $page, limit: $limit, filters: $filters) {
      ${BUDGET_PAGE_INFO}
      items {
        id
        name
        budget
      }
    }
  }
`;

export const GET_PROJECTS_WITH_BUDGETS = gql`
  query GetProjectsWithBudgets($page: Int!, $limit: Int!, $filters: [FilterProject]) {
    projectsPagination(page: $page, limit: $limit, filters: $filters) {
      ${BUDGET_PAGE_INFO}
      items {
        id
        name
        budget
      }
    }
  }
`;

export const GET_AGENTS_WITH_BUDGETS = gql`
  query GetAgentsWithBudgets($page: Int!, $limit: Int!, $filters: [FilterAgent]) {
    agentsPagination(page: $page, limit: $limit, filters: $filters) {
      ${BUDGET_PAGE_INFO}
      items {
        id
        name
        budget
      }
    }
  }
`;

export const GET_WORKFLOW_TEMPLATES_WITH_BUDGETS = gql`
  query GetWorkflowTemplatesWithBudgets(
    $page: Int!
    $limit: Int!
    $filters: [FilterWorkflow_template]
  ) {
    workflow_templatesPagination(page: $page, limit: $limit, filters: $filters) {
      ${BUDGET_PAGE_INFO}
      items {
        id
        name
        budget
      }
    }
  }
`;

// id → name hydration for analytics breakdown card (Phase 3.3.2 — routines
// dimension). Slice to limit=10 server-side; the breakdown only renders the
// top contributors anyway.
export const GET_ROUTINES_BY_IDS = gql`
  query GetRoutinesByIds($ids: [String]!) {
    workflow_templatesPagination(
      page: 1
      limit: 10
      filters: [{ id: { in: $ids } }]
    ) {
      items {
        id
        name
      }
    }
  }
`;

// id → name hydration for analytics breakdown card (3.3.5 — closes the
// "teams/roles shown as raw ids" gap left after 3.3.2). FilterRole and
// FilterTeam do NOT expose an `id` field (only name/agents/workflows for
// Role, name/description/... for Team) so we can't id-filter server-side.
// Fetch the full set instead and match client-side. limit=200 covers any
// realistic org (revisit when a tenant pushes past it). Naming kept as
// GET_*_BY_IDS for symmetry with the other hydration queries; no $ids
// variable so the server doesn't reject "unused variable".
export const GET_ROLES_BY_IDS = gql`
  query GetRolesByIds {
    rolesPagination(page: 1, limit: 200) {
      items {
        id
        name
      }
    }
  }
`;

export const GET_TEAMS_BY_IDS = gql`
  query GetTeamsByIds {
    teamsPagination(page: 1, limit: 200) {
      items {
        id
        name
      }
    }
  }
`;
