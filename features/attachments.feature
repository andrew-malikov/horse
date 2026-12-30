Feature: Preview and download attachments

  Scenario: Downloading an attachment reports where it was saved
    Given the app is open
    When I download "nightly.log"
    Then I see "nightly.log" was saved to Downloads

  Scenario: A long attachment name fits in the channel pane
    Given a channel post has a long attachment name
    When I show the "Channels" list
    And I open the channel "design"
    Then I can download the attachment without scrolling the channel sideways

  Scenario: Expanding different files in one reply
    Given the app is open
    When I attach a GIF, a video and a long log
    And I reply "See the recording"
    Then I can expand the animation, play the recording and read the end of the log

  Scenario: Copy an image from a message or its full-size viewer
    Given the app is open
    Then I can copy the image "failures.png" to the clipboard
    When I open the image "failures.png"
    Then I can copy the image "failures.png" to the clipboard

  Scenario: Opening an image shows it full size
    Given the app is open
    When I open the image "failures.png"
    Then I see the image "failures.png" full size

  Scenario: The expanded preview stays in place while the original loads
    Given the original image for "failures.png" is delayed
    When I open the image "failures.png"
    Then I see the enlarged preview until the full resolution image arrives

  Scenario: The expanded preview survives a failed download
    Given the original image for "failures.png" is delayed
    When I open the image "failures.png"
    Then I can still see the enlarged preview if the original fails

  Scenario: An image preview folds away under its name
    Given the app is open
    When I toggle the image "failures.png"
    Then I do not see the image "failures.png"
    When I toggle the image "failures.png"
    Then the message "I checked the last 10 runs" shows the image "failures.png"

  Scenario: Images sent one by one can be scrolled side by side
    Given the app is open
    When I send the wide image "first.svg" as a reply
    And I send the wide image "second.svg" as a reply
    Then I can scroll from "first.svg" to "second.svg" in one row
    When I open the image "second.svg"
    Then I see the image "second.svg" full size

  Scenario: Images attached to one post can be scrolled side by side
    Given the app is open
    When I attach the wide images "first.svg" and "second.svg"
    And I send the reply
    Then I can scroll from "first.svg" to "second.svg" in one row

  Scenario: Peek at an interactive HTML attachment without losing my place
    Given the app is open
    When I attach an interactive HTML report
    And I send the reply
    Then I can inspect the source and return to the same report state
    And Escape from the report returns me to its attachment
