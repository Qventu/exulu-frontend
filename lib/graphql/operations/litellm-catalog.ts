import { gql } from "@apollo/client";

/** The models LiteLLM offers; the single source of model options (model pickers on agents, knowledge and the Sidekick). */
export const GET_AGENT_LITELLM_CATALOG = gql`
  query GetAgentLiteLLMCatalog {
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
