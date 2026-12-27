(() => {
    const KEYS = ["ky_member_since","ky_progress","ky_streak","ky_reading_history","ky_collections","ky_vocab_games_played","ky_vocab_activity","ky_achievements_unlocked_at","ky_achievements_seen","ky_last_level","ky_xp_today","ky_goals","ky_hl_harry-potter-and-the-philosophers-stone-brit-ed","ky_hl_atomic_habits","ky_hl_atomic-habits","ky_hl_the-little-prince","ky_complete_atomic-habits","ky_complete_the-great-gatsby","ky_complete_the-alchemist","ky_onboarding","ky_notif_banner_dismissed","ky_reader_shortcuts_hint_seen","bz:offline:vocab:v1","__vs_mock_seeded"];
    for (const k of KEYS) {
      try { localStorage.removeItem(k); } catch (e) {}
    }
    return KEYS.length;
  })();