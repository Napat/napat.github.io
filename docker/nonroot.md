---
redirect_from: /en/docker/nonroot.html
layout: note
section: article
note: docker
---

<h2 id="tldr">In brief</h2>

Run the application as a regular user. If your Linux environment restricts ports below 1024, you can grant the executable permission to bind to those ports.

## Non-root user

Create the user in your Alpine Dockerfile and select it before the application starts.

```dockerfile
RUN adduser -D -u 1000 nonroot
USER nonroot
```

A container that works on a development machine can fail to bind to port 80 on a Linux host. Check whether that port is privileged in your environment.

<h3 id="วิธีการแก้ไข">Allow the application to bind to a low port</h3>

Use `setcap` to assign `CAP_NET_BIND_SERVICE` to the application binary. This Alpine example installs the tool, sets the capability on `/app/main` and removes the tool before switching users.

```dockerfile
RUN apk add --no-cache libcap && \
    setcap 'cap_net_bind_service=+ep' /app/main && \
    apk del libcap && \
    adduser -D -u 1000 nonroot
USER nonroot
```

## How to run

To run the application, make sure you have Docker and Docker Compose installed on your machine.

1. Clone the repository and navigate to the project directory.

    ```shell
    git clone https://github.com/Napat/docker_nonroot.git
    cd docker_nonroot
    ```

2. Build the Docker image and start the container by running the following command.

    ```shell
    make dcup
    ```

3. Run the following command to test the endpoint at privileged port 80.

    ```shell
    curl http://localhost:80/health
    ```
