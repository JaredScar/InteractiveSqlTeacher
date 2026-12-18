# Querylab

A small interactive SQL tutorial for a friend who is just getting started. They write real queries against a tiny workplace database. SQLite runs in the browser, so there is nothing to install and no query leaves their computer.

Live site: https://jaredscar.github.io/InteractiveSqlTeacher/

Progress, XP, and the current query for each lesson are saved in the browser.

## Lessons

1. Your first SELECT
2. Filtering with WHERE
3. Sorting and limiting
4. Counting and averages
5. Grouping with GROUP BY
6. Matching tables with JOIN
7. Finding gaps with LEFT JOIN
8. Queries inside queries
9. Labels with CASE
10. Ranking every row (window functions)
11. Naming a query (CTEs)
12. Who's on several projects
13. The active-project report

The practice database has four tables: `employees`, `departments`, `projects`, and `assignments`.

## Run it locally

From this folder:

```bash
python -m http.server 8080
```

Open http://localhost:8080. Opening `index.html` as a file will not start the database, because browsers block WebAssembly from `file://` pages.

Check the lesson answers without a browser:

```bash
node test/verify.js
```

## Publish on GitHub Pages

1. Push this repository to GitHub.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Choose the `main` branch and the `/ (root)` folder, then save.
5. After a minute, the site is at `https://<username>.github.io/<repository>/`.

Send your friend that link. The page is the whole tutorial.

### If Pages only offers GitHub Actions

Save this as `.github/workflows/pages.yml`, set the Pages source to **GitHub Actions**, and push again.

```yaml
name: Deploy GitHub Pages
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/upload-pages-artifact@v3
        with:
          path: .
      - id: deployment
        uses: actions/deploy-pages@v4
```

## Add a lesson

Append an object to `LESSONS` in `js/course.js`. Set `ordered: true` when the row order matters, and `names: true` when the column aliases are part of the task. The solution runs on a fresh copy of the seed data every time someone presses Run.

SQLite is [sql.js](https://github.com/sql-js/sql.js) 1.8.0 (MIT). The license is in `vendor/sql.js.LICENSE`.

`sql-learning-mockup.html` is the original single-file mockup this site was built from.
