-- LarahCacheDeck Neon Postgres Schema (Idempotent)
-- Compatible with Neon Auth (Better Auth) TEXT user IDs

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. User Profiles
CREATE TABLE IF NOT EXISTS user_profiles (
  id TEXT PRIMARY KEY,
  email TEXT,
  display_name VARCHAR(255),
  avatar_url TEXT,
  study_preferences JSONB DEFAULT '{
    "theme": "system",
    "autoAdvance": true,
    "showFeedback": true,
    "studyMode": "flip",
    "cardsPerSession": 20,
    "shuffleCards": true
  }'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Decks
CREATE TABLE IF NOT EXISTS decks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  tags TEXT[] DEFAULT '{}',
  card_count INTEGER DEFAULT 0,
  last_studied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT decks_name_check CHECK (char_length(trim(name)) >= 1)
);

-- 3. Uploads (tracked in Neon Object Storage bucket: deck-uploads)
CREATE TABLE IF NOT EXISTS uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  deck_id UUID REFERENCES decks(id) ON DELETE CASCADE,
  file_name VARCHAR(500) NOT NULL,
  storage_key TEXT,
  file_size BIGINT,
  mime_type VARCHAR(150) NOT NULL,
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  error_message TEXT,
  file_deleted BOOLEAN DEFAULT FALSE,
  file_deleted_at TIMESTAMPTZ,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

-- 4. Cards
CREATE TABLE IF NOT EXISTS cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id UUID NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  upload_id UUID REFERENCES uploads(id) ON DELETE SET NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  explanation TEXT,
  card_type VARCHAR(50) DEFAULT 'flashcard' CHECK (card_type IN ('flashcard', 'multiple_choice', 'true_false')),
  options JSONB,
  correct_option_index INTEGER,
  difficulty INTEGER DEFAULT 3 CHECK (difficulty >= 0 AND difficulty <= 5),
  position INTEGER DEFAULT 0,
  tags TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT cards_question_check CHECK (char_length(trim(question)) >= 1),
  CONSTRAINT cards_answer_check CHECK (char_length(trim(answer)) >= 1)
);

-- 5. User Card Stats (with SM-2 Spaced Repetition)
CREATE TABLE IF NOT EXISTS user_card_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  card_id UUID NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  attempts INTEGER DEFAULT 0 CHECK (attempts >= 0),
  correct INTEGER DEFAULT 0 CHECK (correct >= 0 AND correct <= attempts),
  flagged BOOLEAN DEFAULT FALSE,
  flagged_at TIMESTAMPTZ,
  current_streak INTEGER DEFAULT 0,
  best_streak INTEGER DEFAULT 0,
  ease_factor NUMERIC(4,2) DEFAULT 2.50 CHECK (ease_factor >= 1.30),
  interval_days INTEGER DEFAULT 0 CHECK (interval_days >= 0),
  repetitions INTEGER DEFAULT 0 CHECK (repetitions >= 0),
  next_review_at TIMESTAMPTZ,
  first_reviewed_at TIMESTAMPTZ DEFAULT NOW(),
  last_reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_user_card_stats UNIQUE (user_id, card_id)
);

-- 6. Study Sessions
CREATE TABLE IF NOT EXISTS study_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  deck_id UUID NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  mode VARCHAR(50) DEFAULT 'flip' CHECK (mode IN ('flip', 'flashcard', 'multiple_choice', 'flagged_only', 'due_only', 'mixed')),
  started_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  cards_studied INTEGER DEFAULT 0,
  cards_correct INTEGER DEFAULT 0,
  duration_seconds INTEGER,
  completed BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Card Interactions
CREATE TABLE IF NOT EXISTS card_interactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES study_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  card_id UUID NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  interaction_type VARCHAR(50) CHECK (interaction_type IN ('flip', 'multiple_choice', 'flag', 'unflag')),
  correct BOOLEAN,
  quality INTEGER,
  response_time_seconds NUMERIC(10,2),
  selected_option_index INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Deck Shares
CREATE TABLE IF NOT EXISTS deck_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id UUID NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  share_token VARCHAR(64) NOT NULL UNIQUE,
  is_public BOOLEAN DEFAULT TRUE,
  expires_at TIMESTAMPTZ,
  view_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT deck_shares_token_check CHECK (char_length(share_token) >= 10)
);

-- 9. Shared Deck Access
CREATE TABLE IF NOT EXISTS shared_deck_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  share_id UUID NOT NULL REFERENCES deck_shares(id) ON DELETE CASCADE,
  deck_id UUID NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  accessed_at TIMESTAMPTZ DEFAULT NOW(),
  last_studied_at TIMESTAMPTZ,
  UNIQUE(user_id, deck_id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_decks_user_id ON decks(user_id);
CREATE INDEX IF NOT EXISTS idx_decks_created_at ON decks(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_uploads_user_id ON uploads(user_id);
CREATE INDEX IF NOT EXISTS idx_uploads_deck_id ON uploads(deck_id);
CREATE INDEX IF NOT EXISTS idx_uploads_status ON uploads(status);
CREATE INDEX IF NOT EXISTS idx_cards_deck_id ON cards(deck_id);
CREATE INDEX IF NOT EXISTS idx_cards_position ON cards(deck_id, position);
CREATE INDEX IF NOT EXISTS idx_user_card_stats_user_id ON user_card_stats(user_id);
CREATE INDEX IF NOT EXISTS idx_user_card_stats_card_id ON user_card_stats(card_id);
CREATE INDEX IF NOT EXISTS idx_user_card_stats_flagged ON user_card_stats(user_id, flagged) WHERE flagged = TRUE;
CREATE INDEX IF NOT EXISTS idx_user_card_stats_next_review ON user_card_stats(user_id, next_review_at);
CREATE INDEX IF NOT EXISTS idx_study_sessions_user_id ON study_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_study_sessions_deck_id ON study_sessions(deck_id);
CREATE INDEX IF NOT EXISTS idx_study_sessions_started_at ON study_sessions(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_card_interactions_session_id ON card_interactions(session_id);
CREATE INDEX IF NOT EXISTS idx_deck_shares_deck_id ON deck_shares(deck_id);
CREATE INDEX IF NOT EXISTS idx_deck_shares_token ON deck_shares(share_token);
CREATE INDEX IF NOT EXISTS idx_shared_deck_access_user_id ON shared_deck_access(user_id);
CREATE INDEX IF NOT EXISTS idx_shared_deck_access_deck_id ON shared_deck_access(deck_id);

-- Trigger Functions
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_user_profiles_updated_at ON user_profiles;
CREATE TRIGGER update_user_profiles_updated_at
  BEFORE UPDATE ON user_profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_decks_updated_at ON decks;
CREATE TRIGGER update_decks_updated_at
  BEFORE UPDATE ON decks
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_cards_updated_at ON cards;
CREATE TRIGGER update_cards_updated_at
  BEFORE UPDATE ON cards
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_user_card_stats_updated_at ON user_card_stats;
CREATE TRIGGER update_user_card_stats_updated_at
  BEFORE UPDATE ON user_card_stats
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Deck card_count trigger
CREATE OR REPLACE FUNCTION update_deck_card_count()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE decks
    SET card_count = GREATEST(0, card_count - 1),
        updated_at = NOW()
    WHERE id = OLD.deck_id;
    RETURN OLD;
  ELSIF TG_OP = 'INSERT' THEN
    UPDATE decks
    SET card_count = card_count + 1,
        updated_at = NOW()
    WHERE id = NEW.deck_id;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_deck_card_count_trigger ON cards;
CREATE TRIGGER update_deck_card_count_trigger
  AFTER INSERT OR DELETE ON cards
  FOR EACH ROW EXECUTE FUNCTION update_deck_card_count();

-- Share view_count trigger
CREATE OR REPLACE FUNCTION increment_share_view_count()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE deck_shares
  SET view_count = view_count + 1
  WHERE id = NEW.share_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS increment_share_views ON shared_deck_access;
CREATE TRIGGER increment_share_views
  AFTER INSERT ON shared_deck_access
  FOR EACH ROW EXECUTE FUNCTION increment_share_view_count();
