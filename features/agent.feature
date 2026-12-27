Feature: Private thread chats

  Scenario: Private chats stay separate while the thread and its agent share a narrow window
    Given the app is open
    When I set the window width to 1420
    And I ask about the whole thread
    Then the thread and the private chat are side by side
    When I start a second chat and write a private draft
    And I set the window width to 780
    Then my second private draft is docked under the thread
    When I insert one action from the first chat
    Then only that action is in the reply draft
    And the thread still has 6 messages

  Scenario: Ask about a thread from the channel reply sheet
    Given the app is open
    When I set the window width to 850
    And I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I open thread chat from the reply sheet
    Then the agent sees the deploy thread

  Scenario: A source takes me to the original message without losing my question
    Given the app is open
    When I set the window width to 1280
    And I ask about the whole thread
    And I follow the first action source with a draft
    Then I can read the build question alongside my private draft

  Scenario: Changing the model in one private chat leaves the other chat alone
    Given the agent can report its model and effort
    When I set the window width to 1280
    And I open two chats with different providers
    Then the first chat still uses the original provider
