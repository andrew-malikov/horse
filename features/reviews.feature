Feature: GitLab reviews

  Scenario: Approval is remembered only for the reviewed revision
    Given a merge request with a write-only approval token
    When I open the thread "Anyone looked at why"
    And I approve the linked merge request
    Then the refreshed preview lets me rethink my approval
    When GitLab refuses to remove my approval
    Then refreshing after a push offers approval for the new revision

  Scenario: A preset prepares a channel draft only for the configured GitLab server
    Given a merge request with a write-only approval token
    When I press Shift twice
    And I run the command "Send MR to review"
    And I create a design review preset
    Then a link from another GitLab server keeps the preset in edit mode
    When I select the preset with the configured merge request link
    Then the design composer contains the prepared review
