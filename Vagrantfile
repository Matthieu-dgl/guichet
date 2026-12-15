Vagrant.configure("2") do |config|
    config.vm.box = "bento/debian-13"
    nodes = [
        { name: "master1", ip: "192.168.99.11" },
        { name: "worker1", ip: "192.168.99.12" },
        { name: "worker2", ip: "192.168.99.13" }
    ]

    nodes.each do |node|
        config.vm.define node[:name] do |node_config|
            node_config.vm.hostname = node[:name]

            node_config.vm.provider "vmware_desktop" do |v|
                v.memory = node[:name] == "master1" ? 4096 : 2048
                v.cpus = 2
            end

            # IP fixe en alias sur l'interface DHCP, appliquée tout de suite puis à chaque boot.
            # Heredocs entre quotes : aucune expansion par le shell au provisioning.
            node_config.vm.provision "shell", env: { "STATIC_IP" => node[:ip] }, inline: <<-'SHELL'
                cat > /usr/local/bin/static-alias.sh <<'EOF'
#!/bin/sh
IFACE=$(ip -o link show | awk -F': ' '$2 ~ /^(eth|ens|enp)/ {print $2; exit}')
[ -n "$IFACE" ] || { echo "aucune interface trouvee" >&2; exit 1; }
ip addr show dev "$IFACE" | grep -q " ${STATIC_IP}/" || ip addr add "${STATIC_IP}/24" dev "$IFACE"
EOF
                chmod +x /usr/local/bin/static-alias.sh

                cat > /etc/systemd/system/static-alias.service <<EOF
[Unit]
Description=Assign static IP alias
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
Environment=STATIC_IP=${STATIC_IP}
ExecStart=/usr/local/bin/static-alias.sh
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
EOF
                systemctl daemon-reload
                systemctl enable --now static-alias.service
                systemctl enable --now ssh
            SHELL
        end
    end
end
