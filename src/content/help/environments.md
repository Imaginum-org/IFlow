**Environments** keeps the settings your software needs, such as API keys and database addresses, out of chat and email. Values are stored encrypted.

![Environments, with who may open each one](environments)

## Create one

Admins press **New environment**, give it a name such as Production or Staging, and choose its project.

## Add variables

Open the environment. Add them one at a time, or choose **Paste .env** and paste a whole file.

## Use them

Values are hidden until you reveal them. Copy one value, or press **Copy .env** to get everything as NAME=value lines.

## Decide who gets in

Admins press **Manage access** and choose for each person: **Can view** or **Can edit**. You can do the same on a person’s page in **Admin**.

People only see the environments they were given. Admins see all of them. Who changed which variable is in the [audit log](/help/workspace), by name and never by value.

> Someone left who could read your secrets? Taking away access doesn’t change what they already saw. Change those keys where they come from.
