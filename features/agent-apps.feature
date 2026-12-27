Feature: Interactive MCP tool results in private chats
  Scenario: An app can only act with approval
    Given the desktop browser adds its native bridges to child frames
    And a private agent tool returned an MCP App
    Then the app receives its inputs and result in isolation
    When I expand the app and return
    And I decline its first tool request and allow the second
    Then the app receives only the approved result
    And the app can send a message to this chat after approval

  Scenario: A saved tool result outlives its session
    Given a private chat has only an expired app result
    Then the completed tool is visible without an app
