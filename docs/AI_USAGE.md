# How we used generative AI

Each member writes their own section, in their own words. Keep it short and honest: say what the
AI did, what you checked, and what you changed. Delete the guidance in _italics_ once you have
filled in a section.

Tools the project has used so far: Claude Code (code, tests, documents, UML scripts) and the
DeepSeek API (the AI inside Butch at run time).

## Kaiden Penney

**Tools I used:** The main tool I used was Claude Code, as it helped outline, plan, code, and make quick branch changes in GitHub. I also used Docker, PostgreSQL, and LucidChart

**What I used them for:** Claude played a large part of this project, with contributions to testing and debugging our code. When planning out markdown files, I had Claude create templates for us to follow, inputting info and our ideas such as the use cases, technical work, and issues for it to then reword and pass into our md files. For the UML diagrams, I used LucidChart AI to help cleanly design our diagrams nicely, then passing them back into Claude to get the clean white background look with the crimson and grey colors with legends off to the side. Docker was used to host our backend changes locally between Dav and I's machines until we then got railway to host our PostgreSQL server for an http website.

**How well it worked:** Claude had issues with the markdown files, and required lot's of review and revisions through the process of software driven development, including making sure that changes to certain documents reflected on others. However, for understanding our designing plans and architecutre, the work it contributed towards our Butch AI project has been exceptional so far in accessing and completing the work.

**How I checked the output:** I worked step by step with Claude agents, reviewing each output for markdown files and if it code was involved, would create small steps including test outputs to make sure everything worked and save locally before merging into a branch, checking with Dav, then eventually pushing to main. I kept details very tight so that additional nonsense wasn't added to main and would rather stay in a separate branch or locally and not contributed to the main or rather deleted if nonsensical.

**What I can explain and change myself:** The fullstack architecture of our project at a highlevel describing what API is used, frontend, and backend, and how data is saved from the services that we are using for inputs and reactions from Butch. I can also explain and make changes to the UML diagrams, working side by side Claude inputting my expectations, receiving and output and then revisioning what it has given me.

## Davit Mkhoyan (Dav)

**Tools I used:** Railway, PostgreSQL, Deepseek, Claude, LucidChart

**What I used them for:** I used railway to host the server so we no longer needed docker desktop. PostgreSQL I setup as the database to our server and Deepseek as the AI to reword our knowledge base for the WSU Butch feel. LucidChart was used to assist in making the diagrams that Kaiden worked on.

**How well it worked:** Railway and PostgreSQL work actively in the fact that the same machine that opens up the Butch AI can remember past conversations and quick messages from beforehand, being quickly accessible to ask the same question and get an output.

**How I checked the output:** Manual tests as well as tests under App.test.tsx. We asked several realted questions and all were able to output the same answer with different wording.

**What I can explain and change mysself:** I explain the full railway setup and how it connects to the express API, uses PostgreSQL, and how I swapped it from DockerDesktop to what is now our accessible http website.

## How Butch uses AI (shared)

Butch answers from the verified knowledge base first. DeepSeek only
phrases the reply, and answers questions outside the knowledge base from general knowledge. The
facts that change with time (open now, deadline passed) are worked out in code. Without an API
key or if the API fails, Butch answers from the knowledge base alone. Note the limit: general
knowledge answers are not verified, which is why marking them is planned for sprint 3 (T-46)._

## Limits and risks

_What can go wrong with AI in this project (wrong or made-up facts, prompt injection, cost of a
public API key) and what we do about it. See [SECURITY_REVIEW.md](SECURITY_REVIEW.md)._
