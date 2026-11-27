# Thread Instructions (BB plugin)

Collapsible section on the thread Info tab that shows the exact system instructions BB injected into the thread: plugin tool instructions, dynamic plugin instructions, `<dataDir>/AGENTS.md` and the workspace `.bb/AGENTS.md`. Use it to debug what an agent actually received.

Status: work in progress (scaffold). BB core does not persist the assembled instructions today; this plugin needs the VK core feature `thread-instructions` (`vk/experimental`) that records the text sent with `thread.start`. Without it the section says the snapshot is unavailable.

## Run

```sh
npm install
bb plugin build
bb plugin install .
```

Tags: `bb`, `bb-plugin`.
