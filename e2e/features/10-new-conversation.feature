# US-10 | FR-06, FR-07
Feature: Start a new conversation
  As a returning user, I want to start a new conversation and clear my chat history, so
  that I can ask about a new topic without old messages cluttering the screen.

  Scenario: Starting a new conversation clears the chat window
    Given I have an active conversation with 5 exchanged messages
    When I click "New Conversation"
    Then the chat window is cleared
    And I see Butch's default greeting message
