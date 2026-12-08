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

  Scenario: Filtering finds channels in collapsed categories
    Given the app is open
    When I show the "Channels" list
    And I toggle the "Channels" category
    Then the "Channels" category is collapsed with 2 unread mentions
    When I filter channels for "  DES  "
    Then I see the channel "design"
    And I do not see the channel "agents"
    When I filter channels for "no-such-channel"
    Then I see "No matching channels" in the channel list
    When I clear the channel filter
    Then the "Channels" category is collapsed with 2 unread mentions
    And I do not see the channel "design"

  Scenario: Muting a channel preserves its mention badge
    Given the app is open
    When I show the "Channels" list
    Then "design" has the channel status "2 unread mentions"
    When I run the channel action "Mute channel" for "design"
    Then "design" has the channel status "Muted. 2 unread mentions"
    When I open the channel "design"
    Then "design" has the channel status "Muted. 1 unread mention"
    When I click "3 replies"
    Then "design" has the channel status "Muted."
    When I run the channel action "Unmute channel" for "design"
    Then "design" has the channel status ""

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
    Then the command bar excludes "Move to Imbox"
    When I run the command "Move" with the keyboard
    Then the move picker shows "From Guest"
    And the command bar excludes "Guest"
    When I run the command "Imbox" with the keyboard
    Then the "Guest" space does not list the thread "Thread list on the right"
    And the "Imbox" space lists the thread "Thread list on the right"

  Scenario: Dragging a thread onto a space files it there
    Given the app is open
    When I drag the thread "Thread list on the right" to the "Imbox" space
    Then the "Guest" space does not list the thread "Thread list on the right"
    And the "Imbox" space lists the thread "Thread list on the right"

  Scenario: A new space takes threads
    Given the app is open
    When I add the space "Later"
    And I open the thread "Thread list on the right"
    And I press Shift twice
    And I run the command "Move"
    And I run the command "Later"
    Then the "Later" space lists the thread "Thread list on the right"

  Scenario: Empty spaces hide on request
    Given the app is open
    Then I see the space "Imbox"
    When I choose "Hide empty spaces" in the spaces menu
    Then I do not see the space "Imbox"
    And I see the space "Guest"
    When I choose "Hide empty spaces" in the spaces menu
    Then I see the space "Imbox"

  Scenario: A hidden space shows again from the spaces menu
    Given the app is open
    When I hide the "Imbox" space
    Then I do not see the space "Imbox"
    When I choose "Imbox" in the spaces menu
    Then I see the space "Imbox"

  Scenario: Pinning a channel from a space keeps the conversation in Channels
    Given the app is open
    Then I do not see the space "People"
    And I do not see the space "Bots"
    When I collapse the "Imbox" space
    And I open the channel picker for the "Imbox" space
    And I choose "ci-bot" in the channel picker with the keyboard
    Then the "Imbox" space lists "ci-bot"
    When I reload the app
    Then the "Imbox" space lists "ci-bot"
    When I open "ci-bot" from the "Imbox" space
    Then I see the message "Nightly build failed"
    When I open the channel picker for the "Guest" space
    Then the picker offers to move "ci-bot" from "Imbox"
    When I choose "ci-bot" in the channel picker with the keyboard
    Then the "Guest" space lists "ci-bot"
    And the "Imbox" space does not list "ci-bot"
    When I unpin "ci-bot" from the "Guest" space
    Then the "Guest" space does not list "ci-bot"
    When I show the "Channels" list
    Then I see the channel "ci-bot"

  Scenario: Renaming a space
    Given the app is open
    When I rename the "Imbox" space to "Chores"
    Then I see the space "Chores"
    And I do not see the space "Imbox"

  Scenario: Deleting a space sends its threads to Guest
    Given the app is open
    When I drag the thread "Thread list on the right" to the "Imbox" space
    And I delete the "Imbox" space
    Then I do not see the space "Imbox"
    And the "Guest" space lists the thread "Thread list on the right"

  Scenario: Opening a person shows our direct messages
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    Then I see the message "Lunch today?"
    And I do not see the message "deploy-fix"

  Scenario: Replies to a direct message unfold under it
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    Then the replies show the message "deploy-fix"

  Scenario: Reconnecting keeps inline replies open and preserves the draft
    Given a direct message is edited and receives a reply while Horse is offline
    When I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I draft the reply "I can review it"
    And Horse reconnects
    Then I see the message "Review my deployment script"
    And the replies show the message "The deployment is ready"
    And the replies show the message "deploy-fix"
    And the reply draft contains "I can review it"

  Scenario: Writing to a person posts in our direct messages
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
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

  Scenario: A message previews its linked messages inline and lets me copy their links
    Given the app is open
    Then the message "Same race as before" previews "@erin" on one line saying "The db fixture teardown races"
    And the message "Same race as before" previews "@bob" on one line saying "Fixed by awaiting teardown"
    When I copy "@erin"'s message link from "Same race as before"
    Then the clipboard has "https://mock.example.com/team/pl/aaaaaaaaaaaaaaaaaaaaaaaaaa?from=thread"

  Scenario: Hovering a message's reactions lists who reacted
    Given the app is open
    Then hovering the reactions on "I checked the last 10 runs" lists "alice, bob, dave"

  Scenario: Reacting in an expanded thread and removing the reaction
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I add the reaction "tada" to "deploy-fix"
    Then the message "deploy-fix" has 1 "🎉" reactions
    When I toggle the reaction "tada" on "deploy-fix"
    Then the message "deploy-fix" has no "tada" reaction

  Scenario: Editing and deleting my own post in a direct message
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    And I reply "I am on my way"
    And I edit the message "I am on my way" to "I will be there in five"
    Then I see the message "I will be there in five"
    When I delete the message "I will be there in five"
    Then I do not see the message "I will be there in five"

  Scenario: A draft and attachment survive reloading
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I draft the reply "Take a look at this"
    And I attach the image "screenshot.png"
    Then the reply box shows the image "screenshot.png"
    When I reload the app
    And I open the thread "Anyone looked at why"
    Then the reply draft contains "Take a look at this"
    And the reply box shows the image "screenshot.png"
    When I send the reply
    Then I see the message "Take a look at this"
    When I reload the app
    And I open the thread "Anyone looked at why"
    Then the reply draft is empty

  Scenario: Downloading an attachment reports where it was saved
    Given the app is open
    When I download "nightly.log"
    Then I see "nightly.log" was saved to Downloads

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
    When I open the thread "Thread list on the right"
    And I open the emoji picker and type ":smile" in the reply
    Then the emoji results show "smile" and exclude "100"
    When I pick "tada" from my emoji favorites
    Then the reply draft contains "🎉"

  Scenario: Formatting and the emoji picker compose a Markdown reply
    Given the app is open
    When I make "Ship it" bold in the reply box
    And I add the emoji "tada" at the end of the reply
    And I send the reply
    Then the message "Ship it 🎉" shows "Ship it" in bold
    And the reply has no send later control

  Scenario: A failed send keeps the draft and attachments with their thread
    Given the first reply fails
    When I open the thread "Anyone looked at why"
    And I attach the image "screenshot.png"
    And I reply "Please retry"
    Then I see the send error "Temporarily offline"
    When I open the thread "Thread list on the right"
    Then the reply draft is empty
    When I open the thread "Anyone looked at why"
    Then the reply draft contains "Please retry"
    And the reply box shows the image "screenshot.png"
    When I send the reply
    Then the message "Please retry" shows the image "screenshot.png"
    And the reply draft is empty

  Scenario: Scheduling queues a reply without posting it immediately
    Given Mattermost supports scheduling
    When I schedule the reply "Tomorrow's update"
    Then I see the scheduling confirmation
    And the reply draft is empty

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

  Scenario: Clicking a group mention opens the group card
    Given the app is open
    When I reply "Can @release_team take a look?"
    And I click the mention "@release_team"
    Then the card for "@release_team" shows "Release Team"
    And the card for "@release_team" shows "2 members"
    And the card for "@release_team" shows "Alice Liddell"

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
