export enum CancellationMode {
  END_OF_PERIOD = 'end_of_period',
  IMMEDIATE = 'immediate',
}

export enum CancellationReason {
  TOO_EXPENSIVE = 'too_expensive',
  NOT_USING_ENOUGH = 'not_using_enough',
  MISSING_FEATURES = 'missing_features',
  SWITCHING_PLAN = 'switching_plan',
  TEMPORARY_PAUSE = 'temporary_pause',
  TECHNICAL_ISSUES = 'technical_issues',
  OTHER = 'other',
}
