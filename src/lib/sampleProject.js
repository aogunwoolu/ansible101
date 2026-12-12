/**
 * A small but realistic project for the variables example: an inventory,
 * group_vars and host_vars, a role with defaults and a dependency, and a
 * playbook that overrides some of it.
 */
export const SAMPLE_PROJECT = [
  {
    name: 'site.yml',
    content: `- name: Web tier
  hosts: web
  become: true
  vars:
    nginx_worker_processes: 4
  roles:
    - nginx
  tasks:
    - name: Open the HTTP port
      ansible.posix.firewalld:
        port: "{{ http_port }}/tcp"
        state: enabled
      when: ansible_os_family == "RedHat"

    - name: Deploy the app config
      ansible.builtin.template:
        src: app.conf.j2
        dest: "/etc/{{ app_name }}/app.conf"
      notify: Reload nginx

  handlers:
    - name: Reload nginx
      ansible.builtin.service:
        name: nginx
        state: reloaded
`,
  },
  {
    name: 'inventory/hosts.ini',
    content: `[web]
web[01:03].example.com

[db]
db01.example.com

[production:children]
web
db
`,
  },
  { name: 'inventory/group_vars/all.yml', content: 'app_name: shop\nhttp_port: 80\nntp_server: pool.ntp.org\n' },
  { name: 'inventory/group_vars/web.yml', content: 'http_port: 8080\nnginx_worker_processes: 2\n' },
  { name: 'inventory/group_vars/production.yml', content: 'log_level: warn\n' },
  { name: 'inventory/host_vars/web02.example.com.yml', content: 'http_port: 9090\n' },
  {
    name: 'roles/nginx/defaults/main.yml',
    content: 'http_port: 80\nnginx_worker_processes: auto\nnginx_user: www-data\nlog_level: info\n',
  },
  { name: 'roles/nginx/meta/main.yml', content: 'dependencies:\n  - common\n' },
  {
    name: 'roles/nginx/tasks/main.yml',
    content: `- name: Install nginx
  ansible.builtin.package:
    name: nginx
    state: present

- name: Write nginx.conf
  ansible.builtin.template:
    src: nginx.conf.j2
    dest: /etc/nginx/nginx.conf
  notify: Reload nginx
`,
  },
  { name: 'roles/common/tasks/main.yml', content: '- name: Set the timezone\n  community.general.timezone:\n    name: UTC\n' },
]
