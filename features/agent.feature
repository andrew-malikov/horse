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
    When I reload the app
    And I open the thread "Thread list on the right"
    Then a new private chat uses my last model and effort

  Scenario: Review agent progress without putting it in a reply
    When I watch the agent check an attachment in a narrow window
    Then I can review the agent's work separately from its answer
    And I can resize the docked chat and restore its height
    When I reload the app
    And I reopen the private chat
    Then I can review the agent's work separately from its answer
    When I insert the answer into my reply
    Then only the final answer is in the reply draft

  Scenario: Explore a report and send a decision back to the agent
    Given the agent can show interactive reports
    When I filter the chart and sort the results
    And I page through the slides
    Then I can submit my decisions without losing my private draft

  Scenario: Run an interactive preview privately
    Given the agent can show interactive reports
    When I run the custom preview
    Then the preview works in isolation and only its summary goes into the reply

  Scenario: Read a comparison before the agent finishes
    When the agent pauses halfway through a comparison
    Then the completed comparison is ready to share

  Scenario: Choose a title model and disable its provider
    Given the app is open
    When I press Shift twice
    And I run the command "Settings"
    And I open the settings section "Models"
    And I choose Claude for private chat titles
    And I check and disable Claude
    Then Claude is unavailable for titles and Codex is still available for chat
