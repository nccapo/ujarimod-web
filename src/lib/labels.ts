// Georgian labels shared by the game, record, player and ranking pages.

export const terminations: Record<string, string> = {
  TERMINATION_CHECKMATE: 'მატი',
  TERMINATION_RESIGNATION: 'დანებება',
  TERMINATION_TIMEOUT: 'დრო ამოიწურა',
  TERMINATION_STALEMATE: 'პატი',
  TERMINATION_DRAW_AGREEMENT: 'ფრე შეთანხმებით',
  TERMINATION_NO_FIRST_MOVE: 'პირველი სვლა არ გაკეთდა',
  TERMINATION_THREEFOLD_REPETITION: 'პოზიციის სამგზის გამეორება',
  TERMINATION_FIFTY_MOVES: '50 სვლის წესი',
  TERMINATION_INSUFFICIENT_MATERIAL: 'მატისთვის არასაკმარისი მასალა',
  TERMINATION_TIMEOUT_VS_INSUFFICIENT_MATERIAL: 'დრო ამოიწურა, მეტოქეს მატის მასალა არ აქვს — ფრე',
}

export const results: Record<string, string> = {
  GAME_RESULT_WHITE_WIN: 'თეთრებმა მოიგეს',
  GAME_RESULT_BLACK_WIN: 'შავებმა მოიგეს',
  GAME_RESULT_DRAW: 'ფრე',
}

export const categories: Record<string, string> = {
  TOURNAMENT_CATEGORY_OPEN_100: 'Open 100',
  TOURNAMENT_CATEGORY_MASTERS: 'Masters',
  TOURNAMENT_CATEGORY_GRAND_SLAM: 'Grand Slam',
  TOURNAMENT_CATEGORY_CHALLENGER: 'Challenger',
  TOURNAMENT_CATEGORY_CHRISTMAS_CUP: 'Christmas Cup',
}

export const awardReasons: Record<string, string> = {
  AWARD_REASON_PLACE: 'ადგილი',
  AWARD_REASON_BEYOND_TABLE: 'ცხრილის გარეთ',
  AWARD_REASON_WITHDRAWN: 'ტურნირიდან გავიდა',
  AWARD_REASON_DISQUALIFIED: 'დისკვალიფიკაცია',
}

export const awardStatuses: Record<string, string> = {
  AWARD_STATUS_ACTIVE: 'მოქმედი',
  AWARD_STATUS_SUPERSEDED: 'შესწორდა',
  AWARD_STATUS_REPLACED: 'ჩაანაცვლა ახალმა გათამაშებამ',
  AWARD_STATUS_EXPIRED: 'ვადა გაუვიდა',
}

/** date formats a timestamp for Georgia (sporting-rules: all times are Tbilisi time). */
export const date = (iso?: string, withTime = false) =>
  iso
    ? new Date(iso).toLocaleString('ka-GE', {
        timeZone: 'Asia/Tbilisi',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
      })
    : ''
