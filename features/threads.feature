Feature: Read and reply in threads

  Scenario: The sidebar switches to the channel list
    Given the app is open
    When I show the "Channels" list
    Then I see the channel "design"

  Scenario: Opening a thread shows its messages
    Given the app is open
    When I open the thread "Thread list on the right"
    Then I see the message "Feels odd at first"

  Scenario: Older threads load on request
    Given the app is open
    When I show more threads in the "Guest" space
    And I open the thread "Who's writing the release notes"
    Then I see the message "On it, 14 PRs merged so far."

  Scenario: Moving a thread files it under its space
    Given the app is open
    When I open the thread "Thread list on the right"
    And I press Shift twice
    And I run the command "Move to Duty"
    Then the "Guest" space does not list the thread "Thread list on the right"
    And the "Duty" space lists the thread "Thread list on the right"

  Scenario: A settled thread waits in the settled list
    Given the app is open
    When I open the thread "Thread list on the right"
    And I press Shift twice
    And I run the command "Settle"
    Then I do not see the thread "Thread list on the right"
    When I show the settled threads
    Then I see the thread "Thread list on the right"

  Scenario: Opening a thread marks it read
    Given the app is open
    Then the "Guest" space has 2 unread threads
    When I open the thread "Thread list on the right"
    Then the "Guest" space has 1 unread thread

  Scenario: A collapsed space hides its threads but keeps counting them
    Given the app is open
    When I collapse the "Guest" space
    Then I do not see the thread "Thread list on the right"
    And the "Guest" space has 2 unread threads

  Scenario: Older messages load at the top of the conversation
    Given the app is open
    Then I see the message "Anyone looked at why the nightly build is flaky?"

  Scenario: A message shows its files and reactions
    Given the app is open
    Then the message "I checked the last 10 runs" shows the image "failures.png"
    And the message "I checked the last 10 runs" shows the file "nightly.log"
    And the message "I checked the last 10 runs" has 2 "👍" reactions

  Scenario: Hovering a message's reactions lists who reacted
    Given the app is open
    Then hovering the reactions on "I checked the last 10 runs" lists "alice, bob, dave"

  Scenario: Opening an image shows it full size
    Given the app is open
    When I open the image "failures.png"
    Then I see the image "failures.png" full size

  Scenario: A code block shows its language and copies its code
    Given the app is open
    When I open the thread "Thread list on the right"
    Then the code in the message "Here's the layout" is labelled "ts"
    When I copy the code in the message "Here's the layout"
    Then the clipboard has "const layout = { list: \"right\""

  Scenario: Soft wrap fits a long code line
    Given the app is open
    When I open the thread "Thread list on the right"
    And I turn on soft wrap in the message "Here's the layout"
    Then the code in the message "Here's the layout" fits without scrolling

  Scenario: A long message folds until expanded
    Given the app is open
    When I open the thread "Thread list on the right"
    Then the message "Release checklist" is folded
    When I click "Show more"
    Then the message "Release checklist" is unfolded

  Scenario: A reply appears in the open thread
    Given the app is open
    When I reply "Ship it"
    Then I see the message "Ship it"

  Scenario: Asking the agent about a message answers below it, not in the thread
    Given the app is open
    When I ask the agent "Is this fixed?" about the message "Nice, can you open a PR?"
    Then the agent answers below that message
    And the thread still has 5 messages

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
