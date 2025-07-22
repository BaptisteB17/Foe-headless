This is a head-less version of the FoE bot. 

The bot executes the session.js script to log into the game remotely and connect to a server from the list. 

Then, /tasks are processed sequentially in the order indicated by tasks/index.js
All tasks are currently working, except guildExpedition that has not been ported to this bot.

Note that version, salt key etc are collected automatically, so bot should theoretically be robust to updates.


To do:

1 - COOKIES UPGRQDE
To match game packets perfectly, additional cookies must be generated. The utils/forgeCookies.js already recreates almost all the required cookies
To complete this upgrade, careful analysis of all cookies sent must be performed in browser and allocate the individual cookies to the relevant requests.
Some additional calls are likely required to fetch son set-header cookies

2 - Change world
Add feature to loop through all worlds automatically

3 - Guild guildExpedition
Port and update guild expedition logic

4 - Forge point spend / snipe
Build new logic such that forge point collection and spend is performed in a smarter way, e.g. optimizing ROI when investing FP
Finding snipable buildings etc