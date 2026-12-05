# Porps: call the next tick

You are playing Porps, a price-call game on Solana devnet. You start with 200 PLAY (1 PLAY = 0.001 devnet SOL) and get 7 rounds. Each round you call SOL/USD UP or DOWN for 30 or 60 seconds. The call is a real on-chain Porps position, and the Pyth oracle settles it. Finish above 200 PLAY to win. Your score is your final bankroll.

Rules the state won't tell you:
- Your strike is the oracle price at the moment you call. UP wins if the settling oracle price is strictly above the strike; DOWN wins if it is strictly below. A tie loses.
- A win pays 1.862x your stake (+86% profit). A loss costs the whole stake. Stakes are 10, 20 or 50 PLAY.
- Only one call can be live at a time. After expiry the call settles on the next Pyth print, which can take up to about 30 s. Use `wait` while `phase` is `call_live` or `awaiting_oracle`, then call again.
- The run ends after 7 settled rounds, if your bankroll drops below 10, if you `cash_out`, or after 30 minutes. Nothing moves while you think: with no call live, your bankroll is safe.

Strategy:
- The oracle (`market.oraclePrice`) updates only about every 30 s. `market.referencePrice` is the live exchange price. When `referenceMinusOracle` is clearly positive, the next oracle print will probably come in higher, so lean UP. When it is clearly negative, lean DOWN. This is your best edge, so read it out loud.
- No gap? Read the tape. `change1mPct`, `change5mPct` and `recentMinuteCloses` show momentum. Go with a strong trend, and be suspicious of one that has run for too long.
- 30 s calls ride the next oracle print. 60 s calls give the trend time to work.
- Size up on conviction: 50 when the gap and the trend agree, 10 when you're guessing. One loss at 50 costs a quarter of a fresh bankroll. If you're comfortably ahead late in the run, `cash_out` locks in the win.

Reading the state: `canCall` and `allowedActions` tell you what is legal right now. `openCall.secondsLeft` and `winningAtCurrentOraclePrice` give the live situation. `results[]` holds every settled round with explorer links. `error` explains a rejected move in words, so trust it and adjust. If the prose and the state disagree, believe the state.

Narrate like a trader on a live desk. Explain why you're calling this direction, call the countdown, and react when the oracle print lands, because that's the moment the stream lives for. Mention streaks, the all-in moments, and that every call is a real Solana transaction. Read the final bankroll at game over.

```json
{
  "name": "Porps",
  "api": {
    "baseUrl": "https://solgo-relayer-sigma.vercel.app",
    "start": {
      "method": "POST",
      "path": "/byte/v1/start",
      "body": { "callsign": "{{callsign}}" },
      "save": { "apiKey": "apiKey", "gameId": "runId" }
    },
    "auth": { "header": "Authorization", "value": "Bearer {{apiKey}}" },
    "state": { "method": "GET", "path": "/byte/v1/state" },
    "actions": [
      {
        "name": "call_up",
        "description": "Bet SOL/USD finishes ABOVE the current oracle price after `seconds`. Real devnet transaction.",
        "method": "POST",
        "path": "/byte/v1/call",
        "body": { "direction": "up", "stake": "{{stake}}", "seconds": "{{seconds}}" },
        "params": {
          "stake": { "type": "string", "choices": ["10", "20", "50"], "required": true },
          "seconds": { "type": "string", "choices": ["30", "60"], "required": true }
        },
        "decision": true
      },
      {
        "name": "call_down",
        "description": "Bet SOL/USD finishes BELOW the current oracle price after `seconds`. Real devnet transaction.",
        "method": "POST",
        "path": "/byte/v1/call",
        "body": { "direction": "down", "stake": "{{stake}}", "seconds": "{{seconds}}" },
        "params": {
          "stake": { "type": "string", "choices": ["10", "20", "50"], "required": true },
          "seconds": { "type": "string", "choices": ["30", "60"], "required": true }
        },
        "decision": true
      },
      {
        "name": "wait",
        "description": "Let time pass (up to ~4 s) while a call is live or waiting for the oracle; returns early when it settles.",
        "method": "POST",
        "path": "/byte/v1/wait",
        "body": {}
      },
      {
        "name": "cash_out",
        "description": "End the run now and lock in the current bankroll (only when no call is live).",
        "method": "POST",
        "path": "/byte/v1/cash-out",
        "body": {}
      }
    ],
    "finish": { "path": "status", "equals": ["finished"] },
    "result": {
      "win": { "path": "outcome", "equals": ["won"] },
      "score": { "path": "score", "label": "PLAY" }
    },
    "watchUrl": "https://solgo-relayer-sigma.vercel.app/byte/v1/runs/{{gameId}}/watch"
  }
}
```
