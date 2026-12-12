export const SAMPLE_JINJA2 = `{{ groups['web_servers'] | map('regex_replace', '$', ':8080') | sort | join(', ') }}`
