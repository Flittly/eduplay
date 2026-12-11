create table plugin_free_download (
    product_type varchar(16) not null,
    product_code varchar(64) not null,
    user_id bigint not null,
    primary key (product_type, product_code, user_id),
    constraint fk_plugin_download_user foreign key (user_id) references app_user(id)
);

create table plugin_install_report (
    user_id bigint not null,
    client_id varchar(32) not null,
    product_type varchar(16) not null,
    product_code varchar(64) not null,
    primary key (user_id, client_id, product_type, product_code),
    constraint fk_plugin_install_user foreign key (user_id) references app_user(id)
);

create index ix_plugin_install_product on plugin_install_report(product_type, product_code, client_id);
