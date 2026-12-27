Feature: Published HTML visuals in private thread chats

  Scenario: Explore multiple visuals and share only the answer
    Given the desktop browser adds its native bridges to child frames
    And the agent publishes two visuals in a private chat
    Then both visuals appear in order and work in isolation
    When I expand the first visual and return
    Then its state survives and it fits the narrow chat
    When I reload the app
    And I reopen the private chat
    Then both visuals appear in order and work in isolation
    When I insert the answer into my reply
    Then the reply draft contains only the visual summary

  Scenario: An injected host bridge cannot be accessed by a publication
    Given the host injects a locked Electrobun bridge into child frames
    And the agent publishes two visuals in a private chat
    Then the visual refuses to run
