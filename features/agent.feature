Feature: Ask the agent about a message

  Scenario: Opening and closing the agent panel on a joined code block
    Given a direct message has consecutive replies by the same author
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    Then the code in the message "deploy-fix" is labelled "text"
    When I copy the code in the message "deploy-fix"
    Then the clipboard has "deploy-fix"
    When I hover over the thread reply box
    Then the joined reply "deploy-fix" hides its message menu button
    When I hover over the text "deploy-fix"
    Then the joined reply "deploy-fix" shows its message menu button
    When I open the agent panel from the message menu on "deploy-fix"
    Then the agent input in "deploy-fix" has focus
    When I click "Close agent panel"
    Then focus returns to the message menu on "deploy-fix"

  Scenario: Asking the agent about a message answers below it, not in the thread
    Given the app is open
    When I ask the agent "Is this fixed?" about the message "Nice, can you open a PR?"
    Then the agent answers below that message
    And the thread still has 6 messages

  Scenario: Following up keeps the conversation with the agent
    Given the app is open
    When I ask the agent "Is this fixed?" about the message "Nice, can you open a PR?"
    And I follow up with "Who fixed it?"
    Then the agent conversation shows "Is this fixed?" and "Who fixed it?"

  Scenario: Collapsing and expanding the agent conversation
    Given the app is open
    When I ask the agent "Is this fixed?" about the message "Nice, can you open a PR?"
    And I toggle the agent conversation
    Then I do not see the agent conversation
    When I toggle the agent conversation
    Then the agent conversation shows "Is this fixed?"
