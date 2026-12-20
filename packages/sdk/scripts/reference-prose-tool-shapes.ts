import type { ReferenceGroupProse } from './reference-prose-types'

export const toolShapeGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Tool shapes',
    intro:
      'The input of each tool comes from the schema the tool validates with, so the type a page reads is the type the tool parsed. The output is the shape the tool returns. Read one side with `ToolInputOf` or `ToolOutputOf` instead of copying a field list.',
    entries: [
      {
        name: 'ToolName',
        summary:
          'The prebuilt and shared tools this module types: bash, the file tools, web tools and sub-agent spawn.',
      },
      {
        name: 'ToolTypes',
        summary: 'The parsed input and output type of each tool, keyed by its name.',
        members: {
          bash: 'Run a shell command and return its exit code and output.',
          read: 'Read a text file, or a picture or document as a file part.',
          write: 'Write a whole file.',
          edit: 'Replace one exact string in a file.',
          multi_edit: 'Apply several edits to one file.',
          grep: 'Search file contents by regular expression.',
          glob: 'Find files by glob pattern.',
          web_search: 'Search the web for ranked results.',
          web_fetch: 'Fetch a page, or a pdf as text.',
          agent_spawn: 'Start a sub-agent on one brief.',
          final_answer: 'Finish the turn with the validated result.',
        },
      },
      {
        name: 'ToolInputOf',
        summary: "The parsed input of one tool, such as `ToolInputOf<'bash'>`.",
      },
      {
        name: 'ToolOutputOf',
        summary: "The output of one tool, such as `ToolOutputOf<'read'>`.",
      },
      {
        name: 'BashInput',
        summary:
          'The bash input the prebuilt tool accepts: a command, and optionally its name, workdir and timeout.',
        members: {
          command: 'The command line to run.',
          description:
            'What the command does, in a few words. The tool fills it from the command when omitted.',
          workdir: 'The directory to run in. Defaults to the project directory.',
          timeoutMs: 'Kill the command after this long.',
        },
      },
      {
        name: 'ReadInput',
        summary: 'The read input: a path, and optionally an offset and a line limit.',
        members: {
          path: 'The file to read. A relative path resolves against the project directory.',
          offset: 'The first line to return, 1-based.',
          limit: 'The most lines to return.',
        },
      },
      {
        name: 'WriteInput',
        summary: 'The write input: a path and the whole content.',
        members: {
          path: 'The file to write.',
          content: 'The whole file content, byte for byte.',
        },
      },
      {
        name: 'EditInput',
        summary:
          'The edit input: a path, the exact old string, the new string, and whether to replace every match.',
        members: {
          path: 'The file to change.',
          oldString: 'The exact text to replace. Empty creates the file.',
          newString: 'The text to put in its place.',
          replaceAll: 'Replace every match instead of requiring one.',
        },
      },
      {
        name: 'MultiEditInput',
        summary: 'The multi-edit input: a path and an ordered list of edits.',
        members: {
          path: 'The file to change.',
          edits: 'The edits, applied in array order against the previous result.',
        },
      },
      {
        name: 'GrepInput',
        summary:
          'The grep input: a pattern, and optionally a path, a file-name glob, a paging window and case folding.',
        members: {
          pattern: 'The regular expression to find.',
          path: 'A file or directory to search. Defaults to the project directory.',
          glob: 'A file-name glob to narrow the search.',
          caseInsensitive: 'Match without regard to case.',
          context: 'How many lines to show around each match.',
          headLimit: 'The most lines to return.',
          offset: 'Skip this many matching lines, for paging.',
        },
      },
      {
        name: 'GlobInput',
        summary: 'The glob input: a pattern and an optional start path.',
        members: {
          pattern: 'The glob pattern.',
          path: 'The directory to start in. Defaults to the project directory.',
        },
      },
      {
        name: 'WebSearchInput',
        summary:
          'The web search input: a query, a result count and optional site, freshness and region filters.',
        members: {
          query: 'What to search for.',
          count: 'How many results to ask for.',
          site: 'Search only this host.',
          fresh: 'Keep only results newer than this window.',
          gl: 'The two-letter region code.',
        },
      },
      {
        name: 'WebFetchInput',
        summary:
          'The web fetch input: a url, and optional format, selector, pattern, render, page and timeout options.',
        members: {
          url: 'The url to fetch.',
          format: 'The form to return the page in: markdown, text or html.',
          pattern: 'Keep only the passages that match this expression.',
          timeout: 'Seconds to wait before giving up.',
          selector: 'Read only this part of the page.',
          remove: 'Drop these elements, such as nav and footers.',
          waitFor: 'Wait for this selector before reading the page.',
          render: 'Fetch the page in a browser, for one that needs JavaScript.',
          page: 'Read one page of a long or scanned pdf.',
        },
      },
      {
        name: 'AgentSpawnInput',
        summary:
          'The sub-agent spawn input: the whole brief, because the child cannot see this conversation.',
        members: {
          brief: 'The whole task. The child has no access to this conversation.',
        },
      },
      {
        name: 'FinalAnswerInput',
        summary:
          'The finish call input is the consumer’s output schema, so it stays `unknown` here.',
      },
    ],
  },
]
