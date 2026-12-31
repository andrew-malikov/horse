Feature: Organize threads in spaces

  Scenario: Switching spaces while the window is narrow
    Given the app is open
    When I set the window width to 470
    And I switch to "Channels" from the space picker
    And I open the channel "alice"
    And I set the window width to 1250
    Then I see the message "Can you look at my deploy script?"
    When I show the "Guest" list
    And I set the window width to 470
    And I switch to "Channels" from the space picker
    Then I see the message "Can you look at my deploy script?"

  Scenario: A pinned thread leads its space until unpinned
    Given the app is open
    When I pin the thread "Thread list on the right"
    Then "Thread list on the right" precedes "Anyone looked at why" in spaces
    When I reload the app
    Then "Thread list on the right" precedes "Anyone looked at why" in spaces
    When I unpin the thread "Thread list on the right"
    Then "Anyone looked at why" precedes "Thread list on the right" in spaces

  Scenario: Drafts surface behind pins even when the draft is on an older page
    Given the app is open
    When I show more threads in the "Guest" space
    And I open the thread "Who's writing the release notes"
    And I draft the reply "Count me in"
    Then "Count me in" precedes "Anyone looked at why" in spaces
    When I pin the thread "Thread list on the right"
    Then "Thread list on the right" precedes "Count me in" in spaces
    When I reload the app
    Then "Thread list on the right" precedes "Count me in" in spaces
    And "Count me in" precedes "Anyone looked at why" in spaces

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
    And the "Guest" space shows "1+" items
    And the "Imbox" space lists the thread "Thread list on the right"
    And the "Imbox" space shows "1" items

  Scenario: Shift-click extends the open thread into a selection
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I Shift-click "Thread list on the right" in Spaces
    And I right-click the thread "Thread list on the right" and move it to "Imbox"
    Then the "Imbox" space lists the thread "Thread list on the right"
    And the "Imbox" space lists the thread "Anyone looked at why"

  Scenario: Escape clears the previous selection before moving threads
    Given the app is open
    When I show more threads in the "Guest" space
    And I Shift-click "release notes" in Spaces
    And I press Escape
    And I open the thread "Thread list on the right"
    Then the conversation is titled "~design"
    When I Shift-click "Anyone looked at why" in Spaces
    And I right-click the thread "Anyone looked at why" and move it to "Imbox"
    Then the "Guest" space lists the thread "release notes"
    And the "Imbox" space lists the thread "Thread list on the right"
    And the "Imbox" space lists the thread "Anyone looked at why"

  Scenario: Dragging a thread onto a space files it there
    Given the app is open
    When I drag the thread "Thread list on the right" to the "Imbox" space
    Then the "Guest" space does not list the thread "Thread list on the right"
    And the "Imbox" space lists the thread "Thread list on the right"

  Scenario: A new space can start with routing details
    Given the app is open
    When I create the space "Release" with routing for "Deployment updates" and tags "build, deploy, build"
    Then "Release" still accepts AI routing for "Deployment updates"
    And the "Release" space has tags "build, deploy"

  Scenario: A new space takes threads
    Given the app is open
    When I add the space "Later"
    And I open the thread "Thread list on the right"
    And I press Shift twice
    And I run the command "Move"
    And I run the command "Later"
    Then the "Later" space lists the thread "Thread list on the right"

  Scenario: Each space remembers whether to show settled threads
    Given the app is open
    When I drag the thread "Thread list on the right" to the "Imbox" space
    And I open the thread "Anyone looked at why"
    And I click the thread header button "Settle"
    And I show the settled threads
    Then I see the thread "Anyone looked at why"
    And the "Imbox" space shows "1" items
    And the "Imbox" space lists the thread "Thread list on the right"
    And the "Guest" space lists the thread "Anyone looked at why"
    When I reload the app
    Then the "Guest" space lists the thread "Anyone looked at why"
    And the "Imbox" space lists the thread "Thread list on the right"

  Scenario: Returning to the last thread after clearing a space
    Given the app starts with one open thread
    When I click the thread header button "Settle"
    Then I am caught up in "Guest"
    When I show the settled threads
    Then I see the thread "Anyone looked at why"
    When I hide the settled threads
    Then I am caught up in "Guest"
    When I show the settled threads
    Then I see the message "Nice, can you open a PR?"

  Scenario: Browsing settled threads when their preview cards are unavailable
    Given the app starts with one open thread and unavailable previews
    When I click the thread header button "Settle"
    And I show the settled threads
    Then I see the thread "Anyone looked at why"
    And I see the thread "release notes"

  Scenario: Revisiting a settled thread from a cleared space
    Given the app starts with an older settled thread beyond the first page
    When I click the thread header button "Settle"
    And I revisit "release notes" from the recently settled threads
    Then I see the message "On it, 14 PRs merged so far."
    When I hide the settled threads
    Then I am caught up in "Guest"

  Scenario: Empty spaces hide on request
    Given the app is open
    Then I see the space "Imbox"
    When I choose "Hide empty spaces" in the spaces menu
    Then I do not see the space "Imbox"
    And I see the space "Guest"
    When I choose "Hide empty spaces" in the spaces menu
    Then I see the space "Imbox"

  Scenario Outline: A hidden space shows again from the spaces menu
    Given the app is open
    When I show the "<space>" list
    And I hide the "<space>" space
    Then I do not see the space "<space>"
    When I choose "<space>" in the spaces menu
    Then I see the space "<space>"

    Examples:
      | space  |
      | Imbox  |
      | Recent |

  Scenario: Remember whether to show people in Recent
    Given the app is open
    When I show the "Recent" list
    Then the "Recent" space lists "alice"
    When I click "People in recents"
    And I reload the app
    And I show the "Recent" list
    Then the "Recent" space lists "design"
    And the "Recent" space does not list "alice"
    When I click "People in recents"
    Then the "Recent" space lists "alice"

  Scenario: Returning to a channel I messaged from Spaces
    Given the app is open
    When I show the "Channels" list
    And I open the channel "ci-bot"
    Then I see the message "Nightly build failed"
    When I reply "Investigating"
    Then I see the message "Investigating"
    When I open the channel "alice"
    And I show the "Recent" list
    Then the "Recent" space lists "ci-bot"
    When I show the "Guest" list
    And I Shift-click "Thread list on the right" in Spaces
    And I press Escape
    And I show the "Recent" list
    And I open "ci-bot" from the "Recent" space
    Then I see the message "Nightly build failed"

  Scenario: Renaming the current space with a thread selected
    Given the app is open
    When I drag the thread "Thread list on the right" to the "Imbox" space
    And I show the "Imbox" list
    And I Shift-click "Thread list on the right" in Spaces
    And I rename the "Imbox" space to "Chores"
    Then I see the space "Chores"
    And I do not see the space "Imbox"

  Scenario: Deleting a space sends its threads to Guest
    Given the app is open
    When I drag the thread "Thread list on the right" to the "Imbox" space
    And I delete the "Imbox" space
    Then I do not see the space "Imbox"
    And the "Guest" space lists the thread "Thread list on the right"

  Scenario: Channel rules work without AI providers
    Given the app is open without providers
    Then I can edit channel rules without AI controls

  Scenario: An inactive space still reports its thread counts
    Given the app is open
    When I show the "Imbox" list
    Then I do not see the thread "Thread list on the right"
    And the "Guest" space shows "2+" items
    And the "Guest" space has 2 unread threads

  Scenario: Spaces previews the newest reply below the root
    Given the app is open
    Then the thread "Anyone looked at why" previews "Nice, can you open a PR?"
    When I open the thread "Anyone looked at why"
    And I reply "The fix is ready"
    Then the thread "Anyone looked at why" previews "The fix is ready"

  Scenario: Retrying a failed first page with empty spaces hidden
    Given the first Guest request fails with empty spaces hidden
    When I show the "Guest" list
    And I click "Couldn’t load threads. Retry"
    Then the "Guest" space lists the thread "Thread list on the right"

  Scenario: Hidden destinations stay available in Move and rules
    Given the app is open
    When I hide the "Imbox" space
    And I open the thread "Thread list on the right"
    And I press Shift twice
    And I run the command "Move"
    Then the move picker shows "Imbox (hidden)"
    When I run the command "Imbox (hidden)"
    And I open space rules
    And I route mentions in "alice" to "Imbox (hidden)"

  Scenario: Prioritizing overlapping space rules
    Given the app is open
    When I show the "Channels" list
    And I open space rules
    And I route mentions in "alice" to "Guest"
    And I route mentions in "alice, ci-bot" to "Imbox"
    Then rule 1 takes priority for "alice"
    When I move the second rule up and save
    And I reload the app
    And I open space rules
    Then the first rule routes "alice, ci-bot" to "Imbox"

  Scenario: Rearranging spaces survives a reload
    Given the app is open
    When I drag the space "Guest" onto "Imbox"
    Then the space "Guest" appears before "Imbox"
    When I reload the app
    Then the space "Guest" appears before "Imbox"
    When I drag the space "Guest" onto "Imbox"
    Then the space "Imbox" appears before "Guest"

  Scenario: Pausing AI routing keeps the space and model choices
    Given the app is open
    When I include "Imbox" in AI routing for "Incoming requests"
    And I press Shift twice
    And I run the command "Settings"
    And I open the settings section "Models"
    And I select the routing model "sonnet" for "Claude"
    And I toggle AI routing
    And I reload the app
    Then AI routing is enabled
    When I toggle AI routing
    And I reload the app
    Then AI routing is disabled
    And "Imbox" still accepts AI routing for "Incoming requests"
    When I press Shift twice
    And I run the command "Settings"
    And I open the settings section "Models"
    Then the routing model is "sonnet" for "Claude"

  Scenario: Open a thread from routing activity
    Given the app is open
    And a channel rule routed the design thread to Imbox
    When I show the "Recent" list
    And I click "Routing activity"
    And I open the design thread from its routing entry
    Then I see the message "Feels odd at first"
