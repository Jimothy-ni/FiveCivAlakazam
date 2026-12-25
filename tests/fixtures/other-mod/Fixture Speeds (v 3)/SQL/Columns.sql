-- Fixture Speeds: columns it adds to the game's tables, written in several ways.
ALTER TABLE GameSpeeds ADD COLUMN 'FixtureTradeDuration' INTEGER DEFAULT 30;
ALTER TABLE GameSpeeds ADD FixtureScale real default 1.5; -- no COLUMN word, lower case
/* a Yes/No column */
ALTER TABLE GameSpeeds ADD COLUMN FixtureSeasonal BOOLEAN DEFAULT 0;
ALTER TABLE Traits ADD COLUMN FixtureBonusName TEXT DEFAULT NULL;
CREATE TABLE GameSpeed_FixtureEvents (
	GameSpeedType TEXT REFERENCES GameSpeeds(Type),
	EventName TEXT NOT NULL,
	Turns INTEGER DEFAULT 10
);
INSERT INTO GameSpeed_FixtureEvents (GameSpeedType, EventName, Turns) VALUES ('GAMESPEED_STANDARD', 'Harvest; feast', 12);
-- A list several mods may share, made only if no mod loaded earlier made it.
CREATE TABLE IF NOT EXISTS Fixture_Options (Type TEXT, Value INTEGER DEFAULT 0);
INSERT INTO Fixture_Options (Type, Value) VALUES ('FIXTURE_FAST_TRADE', 1);
