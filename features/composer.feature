Feature: Draft and send messages

  Scenario: Discarding an attachment-only draft
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I attach the file "notes.txt"
    And I press Shift twice
    And I run the command "Drafts"
    Then the only collection result contains "notes.txt"
    When I click "Discard draft"
    Then Drafts is empty
    When I press Escape
    And I press Escape
    Then the reply draft is empty

  Scenario: Finding and discarding drafts across searches
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I draft the reply "First note"
    And I open the thread "Thread list on the right"
    And I draft the reply "Second note"
    And I press Shift twice
    And I run the command "Drafts"
    And I filter the collection by "First"
    Then the only collection result contains "First note"
    When I run the command "First note"
    Then the reply draft contains "First note"
    When I press Shift twice
    And I run the command "Drafts"
    And I choose "Select" from the palette menu for "First note"
    And I filter the collection by "Second"
    And I run the command "Second note"
    And I choose "Discard (2)" from the palette menu for "Second note"
    And I filter the collection by ""
    Then Drafts is empty
    When I press Escape
    And I press Escape
    Then the reply draft is empty

  Scenario: Link a specific thread reply while drafting
    Given the app is open
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I draft the reply "Checking now"
    And I reply with a link to "deploy-fix"
    Then the thread reply box has focus
    And the link to "deploy-fix" precedes "Checking now" in the draft

  Scenario: Cancelling an edit keeps the thread sheet open and restores its draft
    Given the app is open
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I reply "I can review it"
    And I draft the reply "Tomorrow also works"
    And I start editing the message "I can review it"
    And I change the message to "I cannot review it"
    And I cancel the edit with Escape
    Then the replies show the message "I can review it"
    And the reply draft contains "Tomorrow also works"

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

  Scenario: Attaching an image sends it along with the reply
    Given the app is open
    When I attach the image "screenshot.png"
    Then the reply box shows the image "screenshot.png"
    When I reply "See attached"
    Then the message "See attached" shows the image "screenshot.png"

  Scenario: Pasting text and a screenshot into a reply
    Given the app is open
    When I paste the text "See attached" into the reply
    Then the reply draft contains "See attached"
    When I paste a screenshot into the reply
    Then the reply box shows the image "image.png"
    And the reply draft contains "See attached"
    When I send the reply
    Then the message "See attached" shows the image "image.png"

  Scenario: Files alone make a reply, without the ones removed
    Given the app is open
    When I attach the file "notes.txt"
    And I attach the image "screenshot.png"
    And I remove the attachment "screenshot.png"
    And I send the reply
    Then the conversation shows the file "notes.txt"
    And the conversation does not show the image "screenshot.png"

  Scenario: Replace a reply draft with Ctrl+A
    Given the app is open
    When I draft the reply "first draft"
    And I select the whole reply with Ctrl+A and type "second draft"
    Then the reply draft contains "second draft"

  Scenario: Custom emoji in a draft from typing and picker search
    Given the app is open
    When I type "Go :ship_i" in a reply and pick "ship_it"
    Then the reply draft contains "Go :ship_it:"
    When I click "Pick emoji" in the active conversation
    And I search the emoji picker for "ship_i" and pick "ship_it"
    Then the reply draft contains "Go :ship_it: :ship_it:"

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

  Scenario: Pasting and dropping files keeps the text and sends each file once
    Given the app is open
    When I draft the reply "Two documents"
    And I paste the file "notes.txt" into the reply
    And I drop the file "changes.txt" into the reply
    Then the reply draft contains "Two documents"
    When I send the reply
    Then the conversation shows the file "notes.txt"
    And the conversation shows the file "changes.txt"

  Scenario: Cancelling an upload keeps the attachment and text ready to send
    Given the first upload pauses at 60 percent
    When I attach the file "Screen Recording 2026-12-30 at 1.21.16 PM.mov"
    And I reply "Watch this"
    Then I see the upload progress for "Screen Recording 2026-12-30 at 1.21.16 PM.mov"
    When I cancel the upload
    Then the reply draft contains "Watch this"
    And the composer has no send error
    When I send the reply
    Then the conversation shows the file "Screen Recording 2026-12-30 at 1.21.16 PM.mov"
    And the reply draft is empty

  Scenario: A failed send keeps the draft and attachments with their thread
    Given the first reply is delayed
    When I open the thread "Anyone looked at why"
    And I attach the image "screenshot.png"
    And I reply "Please retry"
    And I open the thread "Thread list on the right"
    And the delayed reply fails
    Then the reply draft is empty
    And the composer has no send error
    When I draft the reply "Unrelated draft"
    And I open the thread "Anyone looked at why"
    Then I see the send error "Temporarily offline"
    And the reply draft contains "Please retry"
    And the reply box shows the image "screenshot.png"
    When I click "Retry send"
    Then the message "Please retry" shows the image "screenshot.png"
    And the reply draft is empty
    When I open the thread "Thread list on the right"
    Then the reply draft contains "Unrelated draft"

  Scenario: A failed draft clear does not restore a sent message on return
    Given clearing the sent draft fails once
    When I open the thread "Anyone looked at why"
    And I reply "Already posted"
    Then I see the message "Already posted"
    And I see the send error "Couldn’t save this draft."
    When I open the thread "Thread list on the right"
    And I open the thread "Anyone looked at why"
    Then the reply draft is empty
    When I click "Retry saving"
    Then the composer has no send error
    And I see the message "Already posted"

  Scenario: Marking a thread reply urgent
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I click "Message importance" in the active conversation
    And I click "Urgent"
    And I press Escape
    And I reply "Please investigate"
    Then the message "Please investigate" shows "Urgent" in bold

  Scenario: Scheduling queues a reply without posting it immediately
    Given Mattermost supports scheduling
    When I schedule the reply "Tomorrow's update" for tomorrow at "09:15"
    Then I see the scheduling confirmation
    And the reply draft is empty
    When I press Shift twice
    And I edit the "09:15" reply "Tomorrow's update" to "Final report" at "10:30"
    Then I can cancel the "10:30" reply "Final report"

  Scenario: Completing a group handle after an underscore
    Given the app is open
    When I complete "@release_d" in a reply
    Then I see the message "@release_duty"

  Scenario: Mentioning someone sends their username
    Given the app is open
    When I mention "Alice Liddell" in a reply
    Then I see the message "@alice"

  Scenario: Completing a channel sends its URL name
    Given the app is open
    When I complete the channel in "Ask ~DESIGN-t" with Enter
    Then I see the message "Ask ~design-team"
