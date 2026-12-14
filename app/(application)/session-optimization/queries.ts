/**
 * GraphQL operations for the admin "Session optimization" feature
 * (instance switch, measures and the savings report).
 */
import { gql } from "@apollo/client";

const SETTINGS_FIELDS = `
  licensed
  enabled
  measures {
    dedupe_search_hits
    search_result_cap_enabled
    search_result_cap_tokens
    old_tool_outputs_enabled
    old_tool_outputs_turns
    utility_model
  }
  capRange
  turnsRange
`;

export const GET_SESSION_OPTIMIZATION_SETTINGS = gql`
  query GetSessionOptimizationSettings {
    sessionOptimizationSettings {
      ${SETTINGS_FIELDS}
    }
  }
`;

/**
 * Returns the same shape as the query so a save and the page's refetch stay
 * in sync. `input` carries only the keys being changed (omitted = leave alone).
 */
export const SET_SESSION_OPTIMIZATION_SETTINGS = gql`
  mutation SetSessionOptimizationSettings($input: SessionOptimizationSettingsInput!) {
    setSessionOptimizationSettings(input: $input) {
      ${SETTINGS_FIELDS}
    }
  }
`;

export const GET_SESSION_OPTIMIZATION_SAVINGS = gql`
  query GetSessionOptimizationSavings($days: Int, $agentId: ID) {
    sessionOptimizationSavings(days: $days, agentId: $agentId) {
      days
      inputTokens
      savedTokens
      savedShare
      utilityCalls
      energyLowWh
      energyHighWh
      energyTableVersion
      measures { measure tokens alwaysOn }
    }
  }
`;
