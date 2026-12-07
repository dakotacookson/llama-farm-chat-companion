"""This computer's hostname, IPs and OS."""
import socket
import sys


def local_ips():
    """All IPv4 addresses of this machine (physical, virtual, VPN)."""
    addrs = {local_ip()}
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            addrs.add(info[4][0])
    except socket.gaierror:
        pass
    return {a for a in addrs if not a.startswith("127.")}


def local_ip():
    """Best-guess LAN IP (UDP trick; picks whatever route the OS prefers).
    Callers that care about a specific subnet should use local_ips()."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))  # never actually sent
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


def local_hostname():
    return socket.gethostname().split(".")[0].lower()


def local_os():
    if sys.platform == "win32":
        return "windows"
    if sys.platform == "darwin":
        return "macos"
    return "linux"
