import streamDeck, { LogLevel } from "@elgato/streamdeck";

import { Weather } from "./actions/weather";

// Log everything while developing; lower this to WARN for release.
streamDeck.logger.setLevel(LogLevel.INFO);

streamDeck.actions.registerAction(new Weather());

streamDeck.connect();
