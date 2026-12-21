Feature: Keyboard scheduling on the weekly calendar

  Scenario: Move between quarter hours before scheduling
    Given the app is open
    When I show the "Calendar" list
    And I move down two slots and back one from Monday at "10:30"
    Then the Monday slot at "10:45" has focus
    When I schedule the focused calendar slot
    Then the scheduling popover starts at "10:45" and ends at "11:00"
