import { gql } from "@apollo/client";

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
      measures {
        measure
        tokens
        alwaysOn
      }
    }
  }
`;
