Feature: Read and interact with messages

  Scenario: Channel references open a joined channel by its URL name
    Given the app is open
    When I reply "Ask ~design-team here"
    Then I see the message "Ask ~design-team here"
    When I reply "~design-team"
    And I click "design ~design-team"
    Then I see the message "Thread list on the right"

  Scenario: Copy a link to a specific reply
    Given the app is open
    When I open the thread "Thread list on the right"
    And I copy the link to the message "Feels odd at first"
    Then the clipboard has "https://mock.example.com/team/pl/ffffffffffffffffffffffffff"

  Scenario: My reactions come first even when others are more popular
    Given the app is open
    When I toggle the reaction "eyes" on "I checked the last 10 runs"
    Then the first reaction on "I checked the last 10 runs" is mine with emoji "eyes"
    When I toggle the reaction "eyes" on "I checked the last 10 runs"
    Then the first reaction on "I checked the last 10 runs" is from others with emoji "tada"

  Scenario: A message shows its files and reactions
    Given the app is open
    Then the message "I checked the last 10 runs" shows the image "failures.png"
    And the message "I checked the last 10 runs" shows the file "nightly.log"
    And the message "I checked the last 10 runs" has 2 "👍" reactions

  Scenario: Hovering a message's reactions summarizes who reacted
    Given the app is open
    Then hovering the reactions on "I checked the last 10 runs" lists "🎉 alice, bob, dave +2 more"
    And hovering the reactions on "I checked the last 10 runs" lists "👍 alice, bob"

  Scenario: Reacting in an expanded thread and removing the reaction
    Given a direct message has consecutive replies by the same author
    When I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I add the reaction "tada" from the message menu on "deploy-fix"
    Then the message "deploy-fix" has 1 "🎉" reactions
    When I toggle the reaction "tada" on "deploy-fix"
    Then the message "deploy-fix" has no "tada" reaction

  Scenario: Browsing the reaction grid and adding a custom emoji
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I pick the custom reaction "ship_it" for "deploy-fix"
    Then "deploy-fix" shows the custom reaction "ship_it"
    And "ship_it" comes first when I reopen reactions on "deploy-fix"
    And I can return to my only favorite from another column with the arrow keys

  Scenario: Editing and deleting my own post in a direct message
    Given a direct message has 40 earlier messages
    When I show the "Channels" list
    And I open the channel "alice"
    And I reply "I am on my way"
    And I draft the reply "Bring the keys"
    And I start editing the message "I am on my way"
    Then I can jump to the original message "I am on my way"
    When I change the message to "I will be there in five"
    And I add a mention of "Alice Liddell" to the edit
    And I save the edit with Enter
    Then I see the message "I will be there in five @alice"
    And the reply draft contains "Bring the keys"
    When I delete the message "I will be there in five"
    Then I do not see the message "I will be there in five"

  Scenario: Only people get avatars in mentions
    Given the app is open
    When I reply "Can @Alice and @release_team take a look?"
    Then the mention "@Alice" shows a profile picture
    And the mention "@release_team" has no avatar

  Scenario: Clicking a mention shows who it is
    Given the app is open
    Then I see the status "Holidays December 7-13th" on a message from "carol"
    When I click the mention "@carol"
    Then the card for "@carol" shows "Carol Danvers"
    And the card for "@carol" shows "On vacation"
    And the card for "@carol" shows "Status until"
    And the card for "@carol" shows "QA Engineer"
    And the card for "@carol" shows "carol@example.com"
    And the card for "@carol" shows "GMT+3"
    And the card for "@carol" shows the status emoji "pepe-dance"
    When I copy the handle from the card
    Then the clipboard has "@carol"
    When I copy the email from the card
    Then the clipboard has "carol@example.com"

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
    When I copy the handle from the card
    Then the clipboard has "@release_team"

  Scenario: A bot's inline code handle leads to the duty team
    Given the app is open
    When I reply "No open questions for `@release_duty`"
    And I click the mention "@release_duty"
    Then the card for "@release_duty" shows "Weekday coverage"
    And the card for "@release_duty" shows "Managed by Opszone"
    When I open the main group
    Then the card for "@release_team" shows "2 members"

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

  Scenario: A short channel message with a tall attachment folds as one message
    Given a channel post has a tall attachment
    When I show the "Channels" list
    And I open the channel "design"
    Then the message "Build report" is folded
    When I click "Show more"
    Then the message "Build report" is unfolded
    When I click "Show less"
    Then the message "Build report" is folded

  Scenario: A long message folds until expanded
    Given the app is open
    When I open the thread "Thread list on the right"
    Then the message "Release checklist" is folded
    When I click "Show more"
    Then the message "Release checklist" is unfolded

  Scenario: Expanding a long report in channel history keeps the next section in view
    Given a long report is in the channel history
    When I show the "Channels" list
    And I open the channel "design"
    And I scroll to the report
    And I click "Show more"
    Then the message "Report section 4" is in view
    And the message "Report section 1" is unfolded

  Scenario: Clipboard failure is announced beside the code
    Given the app is open
    When I open the thread "Thread list on the right"
    And the clipboard rejects writes
    And I copy the code in the message "Here's the layout"
    Then the code copy status is "Copy failed"
