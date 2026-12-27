# DevHub

# add react
npx nx add @nx/react
npx nx g @nx/react:app web --bundler=vite --style=css 

# Add NestJS app
npx nx add @nx/nest
npx nx g @nx/nest:app api

# libs
npx nx g @nx/react:lib packages/ui
npx nx g @nx/js:lib utils

# run
npx nx run @dev-hub/web:serve
npx nx run @dev-hub/api:serve

# build
npx nx run @dev-hub/web:build

# tailwind 
npm install tailwindcss @tailwindcss/vite


 events :- 
1.add the project
2.list the project
3.when click run then start process (if any error need to alert users)
4.show the local consoles on log on each project / console tab is there shows on there by each project (like cloud watch)
5.stop process
6.build process

live logs
auto restart
CPU/memory monitor
dependency graph
port conflict detection
environment manager
Node version manager
Docker support
terminal UI
build status

work flow 2.0:- 
1. login 2 users :- developer and organozation (user_type dev,org).
2. register :- email,pwd,name,user type.
3. user org :- 
    1. option for create devs under that org / add devs 
    2. if created then that dev must be under that organization only
    3. if added by org (already existed in system ) 
    4. org decide to remove or delete. if created users then delete from entire db. else remove it from that org.
    5. they have only option for add devs section(include approve section if any devs are requested to join org).
    6. create the project and assign to devs
    7. list all projects and assign projects to users
4. user dev :- 
    1. create own their projects / requesting orgs. (orgs assigns if any projects)
    2. listing projects tab for run,build,stop,live logs


todo notification :- each project have userid (but notification only for specific projects so when requesting or adding devs under organization need to specifically chose projectids, remove the user then orgids and projectids will remove automatically).
