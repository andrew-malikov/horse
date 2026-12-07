Feature: Read and reply in threads

  Scenario: The sidebar switches to the channel list
    Given the app is open
    When I show the "Channels" list
    Then I see the channel "design"

  Scenario: Opening a channel shows its posts
    Given the app is open
    When I show the "Channels" list
    And I open the channel "design"
    Then I see the message "Thread list on the right"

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

  Scenario: Dragging a thread onto a space files it there
    Given the app is open
    When I drag the thread "Thread list on the right" to the "Duty" space
    Then the "Guest" space does not list the thread "Thread list on the right"
    And the "Duty" space lists the thread "Thread list on the right"

  Scenario: A new space takes threads
    Given the app is open
    When I add the space "Later"
    And I open the thread "Thread list on the right"
    And I press Shift twice
    And I run the command "Move to Later"
    Then the "Later" space lists the thread "Thread list on the right"

  Scenario: Empty spaces hide on request
    Given the app is open
    Then I see the space "Duty"
    When I choose "Hide empty spaces" in the spaces menu
    Then I do not see the space "Duty"
    And I see the space "Guest"
    When I choose "Hide empty spaces" in the spaces menu
    Then I see the space "Duty"

  Scenario: A hidden space shows again from the spaces menu
    Given the app is open
    When I hide the "People" space
    Then I do not see the space "People"
    When I choose "People" in the spaces menu
    Then I see the space "People"

  Scenario: Direct messages with bots go to the Bots space
    Given the app is open
    Then the "Bots" space lists "ci-bot"
    And the "People" space does not list "ci-bot"

  Scenario: Renaming a space
    Given the app is open
    When I rename the "Duty" space to "Chores"
    Then I see the space "Chores"
    And I do not see the space "Duty"

  Scenario: Deleting a space sends its threads to Guest
    Given the app is open
    When I drag the thread "Thread list on the right" to the "Duty" space
    And I delete the "Duty" space
    Then I do not see the space "Duty"
    And the "Guest" space lists the thread "Thread list on the right"

  Scenario: Opening a person shows our direct messages
    Given the app is open
    When I open the person "alice"
    Then I see the message "Lunch today?"
    And I do not see the message "deploy-fix"

  Scenario: Replies to a direct message unfold under it
    Given the app is open
    When I open the person "alice"
    And I click "2 replies"
    Then the replies show the message "deploy-fix"

  Scenario: Writing to a person posts in our direct messages
    Given the app is open
    When I open the person "alice"
    And I reply "On my way"
    Then I see the message "On my way"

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

  Scenario: A message shows the messages it links to
    Given the app is open
    Then the message "Same race as before" quotes "erin" saying "The db fixture teardown races"
    And the message "Same race as before" quotes "bob" saying "Fixed by awaiting teardown"

  Scenario: Hovering a message's reactions lists who reacted
    Given the app is open
    Then hovering the reactions on "I checked the last 10 runs" lists "alice, bob, dave"

  Scenario: Opening an image shows it full size
    Given the app is open
    When I open the image "failures.png"
    Then I see the image "failures.png" full size

  Scenario: An image preview folds away under its name
    Given the app is open
    When I toggle the image "failures.png"
    Then I do not see the image "failures.png"
    When I toggle the image "failures.png"
    Then the message "I checked the last 10 runs" shows the image "failures.png"

  Scenario: Attaching an image sends it along with the reply
    Given the app is open
    When I attach the image "screenshot.png"
    Then the reply box shows the image "screenshot.png"
    When I reply "See attached"
    Then the message "See attached" shows the image "screenshot.png"

  Scenario: Files alone make a reply, without the ones removed
    Given the app is open
    When I attach the file "notes.txt"
    And I attach the image "screenshot.png"
    And I remove the attachment "screenshot.png"
    And I send the reply
    Then the conversation shows the file "notes.txt"
    And the conversation does not show the image "screenshot.png"

  Scenario: Typing an emoji's name suggests it
    Given the app is open
    When I type "Ship it :tad" in a reply and pick "tada"
    And I send the reply
    Then I see the message "Ship it 🎉"

  Scenario: Clicking a mention shows who it is
    Given the app is open
    When I click the mention "@carol"
    Then the card for "@carol" shows "Carol Danvers"
    And the card for "@carol" shows "QA Engineer"
    And the card for "@carol" shows "carol@example.com"
    And the card for "@carol" shows "GMT+3"

  Scenario: Clicking a name shows who posted
    Given the app is open
    When I click the name "alice"
    Then the card for "@alice" shows "Alice Liddell"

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

  Scenario: Mentioning someone sends their username
    Given the app is open
    When I mention "Alice Liddell" in a reply
    Then I see the message "@alice"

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
