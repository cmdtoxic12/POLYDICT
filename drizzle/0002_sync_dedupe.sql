-- Remove existing duplicates before adding constraints required by idempotent sync.
DELETE FROM saved_word target
USING (
  SELECT id, row_number() OVER (
    PARTITION BY user_id, language, lower(word)
    ORDER BY created_at, id
  ) AS duplicate_number
  FROM saved_word
) duplicate
WHERE target.id = duplicate.id AND duplicate.duplicate_number > 1;

DELETE FROM learning_activity target
USING (
  SELECT id, row_number() OVER (
    PARTITION BY user_id, activity_date, activity_type
    ORDER BY created_at, id
  ) AS duplicate_number
  FROM learning_activity
) duplicate
WHERE target.id = duplicate.id AND duplicate.duplicate_number > 1;

DELETE FROM search_history target
USING (
  SELECT id, row_number() OVER (
    PARTITION BY user_id, word, language, searched_at
    ORDER BY id
  ) AS duplicate_number
  FROM search_history
) duplicate
WHERE target.id = duplicate.id AND duplicate.duplicate_number > 1;

CREATE UNIQUE INDEX IF NOT EXISTS saved_word_owner_word_unique
  ON saved_word (user_id, language, lower(word));
CREATE UNIQUE INDEX IF NOT EXISTS learning_activity_owner_date_type_unique
  ON learning_activity (user_id, activity_date, activity_type);
CREATE UNIQUE INDEX IF NOT EXISTS search_history_sync_unique
  ON search_history (user_id, word, language, searched_at);
