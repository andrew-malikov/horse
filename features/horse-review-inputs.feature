Feature: Editing review settings and recipients

  Scenario: Correct a GitLab address and save a write-only token
    Given the app is open
    When I try to save an insecure GitLab address
    Then GitLab settings explain the HTTPS requirement
    When I correct the GitLab address and supply a token
    Then the GitLab address is saved without displaying the token

  Scenario: Add another reviewer from the keyboard
    Given a merge request with a write-only approval token
    When I press Shift twice
    And I run the command "Send MR to review"
    And I choose a second reviewer using the arrow keys
    Then both reviewers remain in the preset editor

  Scenario: Mention a group alongside a reviewer
    Given a merge request with a write-only approval token
    When I press Shift twice
    And I run the command "Send MR to review"
    And I add a review group by typing an underscored prefix
    Then the preset mentions both the reviewer and the group
