'use strict';

/* Querylab course.
   Add a lesson by appending an object to LESSONS.
   ordered: true  -> row order must match (ORDER BY lessons)
   names: true    -> column names must match (lessons that teach AS) */

const SEED = `
CREATE TABLE departments (id INTEGER PRIMARY KEY, name TEXT, location TEXT);
INSERT INTO departments VALUES
 (1,'Engineering','New York'),(2,'Finance','London'),(3,'Operations','Chicago'),(4,'Marketing','New York'),(5,'Legal','Remote');

CREATE TABLE employees (id INTEGER PRIMARY KEY, first_name TEXT, last_name TEXT, title TEXT,
  dept_id INTEGER REFERENCES departments(id), salary INTEGER, hire_date TEXT, manager_id INTEGER REFERENCES employees(id));
INSERT INTO employees VALUES
 (1,'Ava','Chen','VP Engineering',1,185000,'2017-03-14',NULL),
 (2,'Marcus','Reid','Senior Engineer',1,142000,'2019-06-01',1),
 (3,'Priya','Nair','Engineer',1,118000,'2021-09-20',2),
 (4,'Tom','Walsh','Engineer',1,112000,'2022-02-07',2),
 (5,'Elena','Rossi','CFO',2,195000,'2016-11-02',NULL),
 (6,'Daniel','Okafor','Financial Analyst',2,88000,'2020-04-15',5),
 (7,'Hannah','Kim','Accountant',2,76000,'2021-01-11',5),
 (8,'Luis','Garcia','Ops Manager',3,104000,'2018-08-23',NULL),
 (9,'Grace','Patel','Ops Analyst',3,69000,'2023-05-30',8),
 (10,'Noah','Brooks','Logistics Coordinator',3,61000,'2024-01-08',8),
 (11,'Mia','Santos','Marketing Lead',4,121000,'2019-10-12',NULL),
 (12,'Jack','Turner','Content Strategist',4,72000,'2022-07-19',11),
 (13,'Zoe','Martin','Data Analyst',NULL,83000,'2024-03-04',NULL);

CREATE TABLE projects (id INTEGER PRIMARY KEY, name TEXT, dept_id INTEGER REFERENCES departments(id), budget INTEGER, status TEXT);
INSERT INTO projects VALUES
 (1,'Platform Migration',1,450000,'active'),(2,'Mobile App v2',1,300000,'planning'),
 (3,'Q4 Audit',2,90000,'active'),(4,'Warehouse Automation',3,260000,'active'),
 (5,'Brand Refresh',4,120000,'done'),(6,'Cost Dashboard',2,40000,'done');

CREATE TABLE assignments (employee_id INTEGER REFERENCES employees(id), project_id INTEGER REFERENCES projects(id), hours INTEGER);
INSERT INTO assignments VALUES
 (2,1,320),(3,1,280),(4,2,150),(3,2,60),(6,3,200),(7,3,240),(6,6,90),
 (9,4,300),(10,4,180),(8,4,120),(12,5,210),(11,5,95),(13,6,140);
`;

const SCHEMA = [
  { name: 'employees', emoji: '🧑‍💼', rows: 13, cols: [
    ['id', 'number', 'pk'], ['first_name', 'text'], ['last_name', 'text'], ['title', 'text'],
    ['dept_id', 'number', 'fk'], ['salary', 'number'], ['hire_date', 'text'], ['manager_id', 'number', 'fk']] },
  { name: 'departments', emoji: '🏢', rows: 5, cols: [['id', 'number', 'pk'], ['name', 'text'], ['location', 'text']] },
  { name: 'projects', emoji: '🚀', rows: 6, cols: [['id', 'number', 'pk'], ['name', 'text'], ['dept_id', 'number', 'fk'], ['budget', 'number'], ['status', 'text']] },
  { name: 'assignments', emoji: '📋', rows: 13, cols: [['employee_id', 'number', 'fk'], ['project_id', 'number', 'fk'], ['hours', 'number']] },
];

const LESSONS = [
  { module: 'Basics', title: 'Your first SELECT',
    concept: `<p>Every SQL query starts with a simple question: <em>which columns do I want, and from which table?</em></p>
             <p><code>SELECT</code> lists the columns, <code>FROM</code> names the table. Want everything? Use <code>*</code>.</p>`,
    example: `SELECT name, location\nFROM departments;`,
    task: `List the <b>first_name</b>, <b>last_name</b> and <b>title</b> of every employee.`,
    hint: `Put the three column names after SELECT, separated by commas.`,
    solution: `SELECT first_name, last_name, title\nFROM employees;`,
    starter: `-- Write your query below\nSELECT \nFROM employees;` },

  { module: 'Basics', title: 'Filtering with WHERE',
    concept: `<p><code>WHERE</code> keeps only the rows that match a condition. Join conditions together with <code>AND</code> or <code>OR</code>.</p>
             <p>Text goes in single quotes, like <code>title = 'Engineer'</code>. Numbers don't need quotes.</p>`,
    example: `SELECT name, budget\nFROM projects\nWHERE status = 'active' AND budget > 100000;`,
    task: `Find the <b>first_name</b> and <b>salary</b> of employees in department <b>1</b> who earn <b>more than 115,000</b>.`,
    hint: `You need two conditions: one about dept_id and one about salary, joined with AND.`,
    solution: `SELECT first_name, salary\nFROM employees\nWHERE dept_id = 1 AND salary > 115000;`,
    starter: `SELECT first_name, salary\nFROM employees\n` },

  { module: 'Basics', title: 'Sorting & limiting',
    concept: `<p><code>ORDER BY</code> sorts your results, smallest first by default. Add <code>DESC</code> to flip it.</p>
             <p><code>LIMIT n</code> keeps just the first <em>n</em> rows. Together they answer “top 3” style questions.</p>`,
    example: `SELECT name, budget\nFROM projects\nORDER BY budget DESC\nLIMIT 2;`,
    task: `Who are the <b>3 highest-paid</b> employees? Show <b>first_name</b> and <b>salary</b>, highest first.`,
    hint: `Sort by salary from biggest to smallest, then keep only 3 rows.`,
    solution: `SELECT first_name, salary\nFROM employees\nORDER BY salary DESC\nLIMIT 3;`,
    starter: `SELECT first_name, salary\nFROM employees\n`, ordered: true },

  { module: 'Summarising data', title: 'Counting & averages',
    concept: `<p>Aggregate functions turn many rows into one handy number: <code>COUNT</code>, <code>SUM</code>, <code>AVG</code>, <code>MIN</code> and <code>MAX</code>.</p>
             <p>Give the result a friendly name with <code>AS</code>, like <code>COUNT(*) AS headcount</code>.</p>`,
    example: `SELECT COUNT(*) AS projects,\n       SUM(budget) AS total_budget\nFROM projects;`,
    task: `Show how many employees there are as <b>headcount</b>, and their average salary rounded to a whole number as <b>avg_salary</b>.`,
    hint: `ROUND(AVG(salary)) gives you a whole number.`,
    solution: `SELECT COUNT(*) AS headcount,\n       ROUND(AVG(salary)) AS avg_salary\nFROM employees;`,
    starter: `SELECT \nFROM employees;`, names: true },

  { module: 'Summarising data', title: 'Grouping with GROUP BY',
    concept: `<p><code>GROUP BY</code> bundles rows together and runs your count or average <em>for each bundle</em>.</p>
             <p><code>WHERE</code> filters rows <em>before</em> they're bundled. <code>HAVING</code> filters the bundles <em>after</em>.</p>`,
    example: `SELECT status, COUNT(*) AS n\nFROM projects\nGROUP BY status;`,
    task: `For each <b>dept_id</b>, show the number of employees as <b>headcount</b>, but only for departments with <b>3 or more</b> people.`,
    hint: `Group by dept_id, then use HAVING COUNT(*) >= 3.`,
    solution: `SELECT dept_id, COUNT(*) AS headcount\nFROM employees\nGROUP BY dept_id\nHAVING COUNT(*) >= 3;`,
    starter: `SELECT dept_id, COUNT(*) AS headcount\nFROM employees\n`, names: true },

  { module: 'Joining tables', title: 'Matching tables with JOIN',
    concept: `<p>Real data is spread across tables. <code>JOIN … ON</code> stitches rows together wherever their IDs match.</p>
             <p>Short nicknames help: write <code>employees e</code> and then <code>e.first_name</code>.</p>`,
    example: `SELECT p.name, d.name AS department\nFROM projects p\nJOIN departments d ON p.dept_id = d.id;`,
    task: `List each employee's <b>first_name</b> next to their department's <b>name</b> (call it <b>department</b>). It's fine to skip anyone without a department.`,
    hint: `Match e.dept_id to d.id.`,
    solution: `SELECT e.first_name, d.name AS department\nFROM employees e\nJOIN departments d ON e.dept_id = d.id;`,
    starter: `SELECT e.first_name, \nFROM employees e\n`, names: true },

  { module: 'Joining tables', title: 'Finding gaps with LEFT JOIN',
    concept: `<p>A normal <code>JOIN</code> drops rows that have no match. A <code>LEFT JOIN</code> keeps every row from the first table and fills the gaps with <code>NULL</code>.</p>
             <p>That makes it great for spotting what's <em>missing</em>: just look for <code>IS NULL</code>.</p>`,
    example: `SELECT e.first_name, d.name\nFROM employees e\nLEFT JOIN departments d ON e.dept_id = d.id;`,
    task: `Which <b>departments don't have any projects</b>? Show just the department <b>name</b>.`,
    hint: `LEFT JOIN projects onto departments, then keep rows where p.id IS NULL.`,
    solution: `SELECT d.name\nFROM departments d\nLEFT JOIN projects p ON p.dept_id = d.id\nWHERE p.id IS NULL;`,
    starter: `SELECT d.name\nFROM departments d\n` },

  { module: 'Going further', title: 'Queries inside queries',
    concept: `<p>A subquery is a little query tucked inside brackets. It runs first, and the main query uses its answer.</p>
             <p>Super handy for questions like “who's above average?”</p>`,
    example: `SELECT name, budget\nFROM projects\nWHERE budget > (SELECT AVG(budget) FROM projects);`,
    task: `Find employees who earn <b>more than the company average</b>. Show <b>first_name</b> and <b>salary</b>.`,
    hint: `Inside the brackets, work out the average salary across all employees.`,
    solution: `SELECT first_name, salary\nFROM employees\nWHERE salary > (SELECT AVG(salary) FROM employees);`,
    starter: `SELECT first_name, salary\nFROM employees\nWHERE salary > ( );` },
];

const CHEERS = [
  'Let\'s do this! 💪',
  'Ooh, a fun one!',
  'You\'re getting the hang of this!',
  'Halfway there, nice going! 🎉',
  'This one\'s super useful at work.',
  'JOINs are where SQL gets powerful ✨',
  'A little detective work this time 🔍',
  'Last one! You\'ve totally got this.',
];
