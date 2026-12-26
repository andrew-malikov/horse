Feature: Right-click actions
  Scenario: Filing a thread without opening it
    Given the app is open
    When I right-click the thread "Thread list on the right" and move it to "Imbox"
    Then I see the message "I checked the last 10 runs"
    And the "Imbox" space lists the thread "Thread list on the right"

  Scenario: Replying from a channel message
    Given the app is open
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "alice"
    And I right-click "Lunch today?" and choose "Reply"
    Then the thread sheet shows the original message "Lunch today?"

  Scenario: Copying an attachment name instead of the containing message
    Given the app is open
    When I right-click "failures.png" and choose "Copy filename"
    Then the clipboard has "failures.png"

  Scenario: Copying a relative workspace link uses the server address
    Given the app is open
    When I right-click "Design channel" and choose "Copy link address"
    Then the clipboard has "https://mock.example.com/team/channels/design"

  Scenario: Copying selected text takes priority over the link under it
    Given the app is open
    When I select the label "Design channel" and copy it by right-clicking
    Then the clipboard has "Design channel"

  Scenario: Editing my own message from the context menu
    Given the app is open
    When I reply "Going to lunch"
    And I right-click "Going to lunch" and choose "Edit message"
    And I change the message to "Back from lunch"
    And I save the edit with Enter
    Then I see the message "Back from lunch"

  Scenario: Opening the full-size preview from a filename
    Given the app is open
    When I right-click "failures.png" and choose "Open preview"
    Then I see the image "failures.png" full size
