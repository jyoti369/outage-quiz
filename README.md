# what broke in 2026

a 10 question quiz on real outages from 2026. each question shows the date, the service and what people saw.
you pick what broke out of 3 choices, then get the cause in one line and a link to where it came from
(the company's own postmortem or status page first, a news report when there is no postmortem).
at the end you get a score card to screenshot and a share link.

live: https://jyoti369.github.io/outage-quiz/

## the questions

all 10 live in one array, `QUESTIONS`, in the `<script id="logic">` block of game.html.
each has `date`, `service`, `saw`, `right`, `wrong` (2), `why` and `src` ([name, url] pairs).
`right` and `why` say only what the linked source says. when a company gave no deeper cause
(youtube, sbi), the answer is just what they said.

## run it

```sh
node test.mjs                                   # data + logic checks
./build.sh http://localhost:8772/ dist          # builds dist/index.html
(cd dist && python3 -m http.server 8772) &
PW=<path to playwright> URL=http://localhost:8772/ node qa.mjs   # headless browser checks, writes og.png
```

no dependencies, no build step beyond build.sh. MIT.
